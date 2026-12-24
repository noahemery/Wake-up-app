import { readPose, PushupCounter } from './pushups.js';

const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => { const n = document.createElement(tag); if (text != null) n.textContent = text; if (cls) n.className = cls; return n; };
const hide = (id, yes) => $(id).classList.toggle('hidden', yes);
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

// ---------- What is saved on this phone ----------
const KEY = 'wakeup.v2', OLD_KEY = 'scanToStop.code', RUN_KEY = 'wakeup.run';
const RUN_KEEP_MS = 60 * 60 * 1000;   // an unfinished alarm can be picked up again for an hour

const defaults = () => ({
  items: [],                          // { code, name, room }
  pushups: { on: true, goal: 10 },
  scan: { on: true, count: 1 },
  nightLook: true,
  lastCodes: [],                      // what was picked last time, so it isn't picked twice in a row
  log: [],                            // { day, time, secs, reps }
});
function load() {
  const d = defaults();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved) return { ...d, ...saved, saved: true };
    const old = localStorage.getItem(OLD_KEY);   // the one code from the first version
    if (old) d.items.push({ code: old, name: 'My first code', room: '' });
  } catch { /* start fresh */ }
  return d;
}
const state = load();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch { alert("Couldn't save. Private tabs don't keep anything, so use a normal tab."); }
}

const dayKey = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
const fmtTime = (d) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const fmtDay = (d) => d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
const wokeToday = () => state.log.some((l) => l.day === dayKey(new Date()));
const place = (item) => (item.room && item.room !== 'Somewhere else' ? item.room : '');

const pushupsOn = () => state.pushups.on;
const scansOn = () => state.scan.on && state.items.length > 0;
const ready = () => pushupsOn() || scansOn();
const scanCount = () => Math.min(state.scan.count, state.items.length);

// ---------- Alarm sound: a harsh WAV made in code ----------
function makeAlarmWav() {
  const rate = 22050, n = Math.floor(rate * 1.6), data = new Int16Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    let on, wave;
    if (t < 0.8) {                                    // 4 fast square-wave beeps, two pitches
      const k = Math.floor(t / 0.2);
      on = t - k * 0.2 < 0.14;
      phase += (k % 2 ? 1900 : 2600) / rate;
      wave = phase % 1 < 0.5 ? 1 : -1;
    } else {                                          // rising sawtooth, clipped to be harsher
      const u = (t - 0.8) / 0.8;
      on = u < 0.94;
      phase += (700 + 2300 * u) / rate;
      wave = clamp((2 * (phase % 1) - 1) * 1.6, -1, 1);
    }
    data[i] = on ? Math.round(wave * 32000) : 0;
  }
  const v = new DataView(new ArrayBuffer(44 + n * 2));
  const str = (o, s) => [...s].forEach((c, j) => v.setUint8(o + j, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, n * 2, true);
  data.forEach((s, i) => v.setInt16(44 + i * 2, s, true));
  let bin = '';
  const bytes = new Uint8Array(v.buffer);
  for (let p = 0; p < bytes.length; p += 0x8000) bin += String.fromCharCode(...bytes.subarray(p, p + 0x8000));
  return 'data:audio/wav;base64,' + btoa(bin);
}
const audio = $('alarmAudio');
audio.src = makeAlarmWav();
audio.load();

let run = null;           // { steps, at, startedAt, practice, swapped, reps }
let watchdog = null;
const loud = () => !!run && !run.practice;

function playAlarm() {
  audio.play()
    .then(() => { if ($('ringMsg').dataset.sound) { $('ringMsg').textContent = ''; delete $('ringMsg').dataset.sound; } })
    .catch(() => { if (loud()) { $('ringMsg').textContent = 'Tap anywhere to restart the sound.'; $('ringMsg').dataset.sound = 1; } });
}
const keepLoud = () => { if (loud() && audio.paused) playAlarm(); };
['touchend', 'click'].forEach((t) => document.addEventListener(t, keepLoud, true));
audio.addEventListener('pause', () => { if (loud()) setTimeout(keepLoud, 50); });

let wakeLock = null;
const holdScreen = () => navigator.wakeLock?.request('screen').then((l) => { wakeLock = l; }).catch(() => {});
const freeScreen = () => { wakeLock?.release().catch(() => {}); wakeLock = null; };

function show(id) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
  window.scrollTo(0, 0);
  paintLook();
}

// ---------- Barcode camera ----------
function loadScript(url) {
  return new Promise((resolve, reject) => {
    const s = el('script');
    s.src = url;
    s.onload = resolve;
    s.onerror = () => { s.remove(); reject(new Error('Could not load ' + url)); };
    document.head.append(s);
  });
}
const libs = {};
function lib(url) {
  libs[url] ??= loadScript(url).catch((e) => { delete libs[url]; throw e; });
  return libs[url];
}
const scannerLib = () => lib('lib/html5-qrcode.min.js');
scannerLib().catch(() => {});

async function startScanner(elId, onCode) {
  await scannerLib();
  const F = Html5QrcodeSupportedFormats;
  const sc = new Html5Qrcode(elId, {
    formatsToSupport: [F.QR_CODE, F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128, F.CODE_39, F.CODE_93, F.ITF, F.CODABAR, F.DATA_MATRIX, F.AZTEC, F.PDF_417],
    useBarCodeDetectorIfSupported: false,
    experimentalFeatures: { useBarCodeDetectorIfSupported: false },
    verbose: false,
  });
  // Scan almost the whole picture: works for wide barcodes and big QR codes.
  const qrbox = (w, h) => ({ width: Math.max(60, Math.floor(w * 0.95)), height: Math.max(60, Math.floor(h * 0.95)) });
  await sc.start({ facingMode: 'environment' }, { fps: 12, disableFlip: false, qrbox }, (text) => onCode((text || '').trim()), () => {});
  return sc;
}
async function stopScanner(sc) {
  if (!sc) return;
  // getState(), not isScanning: isScanning is still false for a moment after the camera turns on.
  try { if (sc.getState() === Html5QrcodeScannerState.SCANNING) await sc.stop(); } catch { /* already off */ }
  try { sc.clear(); } catch { /* already clear */ }
}
function camErrorText(err) {
  const s = `${err?.name || ''} ${err?.message || err || ''}`;
  if (/NotAllowed|Permission/i.test(s)) return 'The camera is blocked. In Safari, open the page menu in the address bar, then Website Settings > Camera > Allow.';
  if (/load|fetch|import/i.test(s)) return "Part of the app didn't load. Check your connection.";
  return 'The camera had a problem: ' + s.trim();
}

// ---------- Push-up camera ----------
let poseModel = null;
function loadPose() {
  poseModel ??= (async () => {
    const { PoseLandmarker } = await import('./lib/mediapipe/vision_bundle.mjs');
    const at = (f) => new URL('lib/mediapipe/' + f, location.href).href;
    return PoseLandmarker.createFromOptions(
      { wasmLoaderPath: at('vision_wasm_internal.js'), wasmBinaryPath: at('vision_wasm_internal.wasm') },
      { baseOptions: { modelAssetPath: at('pose_landmarker_lite.task'), delegate: 'CPU' }, runningMode: 'VIDEO', numPoses: 1 },
    );
  })().catch((e) => { poseModel = null; throw e; });
  return poseModel;
}

function drawArm(points, pose, good) {
  const c = $('poseCanvas'), g = c.getContext('2d');
  g.clearRect(0, 0, c.width, c.height);
  if (!points || !pose) return;
  const chain = [15, 13, 11, 23].map((j) => points[j + pose.side]);   // wrist, elbow, shoulder, hip
  const u = c.width / 100;
  g.strokeStyle = g.fillStyle = good ? '#ffc933' : '#ffffff';
  g.lineWidth = 1.6 * u; g.lineCap = g.lineJoin = 'round';
  g.beginPath(); chain.forEach((p) => g.lineTo(p.x * c.width, p.y * c.height)); g.stroke();
  chain.forEach((p) => { g.beginPath(); g.arc(p.x * c.width, p.y * c.height, 2.2 * u, 0, 7); g.fill(); });
}

const POSE_MSG = {
  none: 'Lean the phone about 4 feet away, side-on, so it sees you from head to hips.',
  find: 'Get into a push-up with your arms straight.',
  up: 'Go down.',
  down: 'Push up!',
};

// Opens the front camera and calls onRep for each push-up. Returns a function that closes it.
async function startPushupCamera(counter, onRep, stale) {
  const video = $('poseVideo'), canvas = $('poseCanvas');
  $('poseMsg').textContent = 'Starting camera…';
  let stopped = false, stream = null;
  const stop = () => {
    stopped = true;
    stream?.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
  };
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } } });
    if (stale()) { stop(); return stop; }
    video.srcObject = stream;
    await video.play();
    $('poseMsg').textContent = 'Getting the counter ready…';
    const model = await loadPose();
    if (stale()) { stop(); return stop; }
    let lastTime = -1;
    const loop = () => {
      if (stopped) return;
      requestAnimationFrame(loop);
      if (!video.videoWidth || video.currentTime === lastTime) return;
      lastTime = video.currentTime;
      if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
        canvas.width = video.videoWidth; canvas.height = video.videoHeight;
        $('cam').style.setProperty('--shape', video.videoWidth / video.videoHeight);
      }
      const now = performance.now();
      const found = model.detectForVideo(video, now);
      const pose = readPose(found.landmarks[0], found.worldLandmarks[0], video.videoWidth / video.videoHeight);
      const r = counter.update(pose, now);
      drawArm(found.landmarks[0], pose, r.phase !== 'find');
      $('poseMsg').textContent = pose || r.phase !== 'find' ? POSE_MSG[r.phase] : POSE_MSG.none;
      if (r.counted) onRep();
    };
    loop();
    return stop;
  } catch (e) { stop(); throw e; }
}

// ---------- The alarm: a list of steps, one at a time ----------
function pickItems(count) {
  const fresh = state.items.filter((i) => !state.lastCodes.includes(i.code));
  const seen = state.items.filter((i) => state.lastCodes.includes(i.code));
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  return [...shuffle(fresh), ...shuffle(seen)].slice(0, count);
}

function saveRun() {
  if (!run || run.practice) return;
  try { localStorage.setItem(RUN_KEY, JSON.stringify(run)); } catch { /* the alarm still works */ }
}
function unfinishedRun() {
  try {
    const r = JSON.parse(localStorage.getItem(RUN_KEY));
    return r && r.at < r.steps.length && Date.now() - r.startedAt < RUN_KEEP_MS ? r : null;
  } catch { return null; }
}
const clearRun = () => { try { localStorage.removeItem(RUN_KEY); } catch { /* nothing saved */ } };

function begin(practice) {
  const old = practice ? null : unfinishedRun();
  if (!old && !ready()) { openSetup(); return; }
  if (old) run = old;
  else {
    const steps = [];
    // Push-ups first and the walk last, so finishing leaves you out of the bedroom.
    if (pushupsOn()) steps.push({ type: 'pushups', goal: state.pushups.goal, count: 0 });
    if (scansOn()) pickItems(scanCount()).forEach((item) => steps.push({ type: 'scan', item }));
    run = { steps, at: 0, startedAt: Date.now(), practice, swapped: false };
  }
  if (!practice) {
    audio.currentTime = 0;
    playAlarm();                       // must happen inside the tap, or iOS blocks the sound
    clearInterval(watchdog);
    watchdog = setInterval(keepLoud, 1000);
  }
  $('ringMsg').textContent = '';
  $('ringing').classList.toggle('loud', !practice);
  hide('quitPractice', !practice);
  saveRun();
  show('ringing');
  holdScreen();
  openStep();
}

let stepRun = 0;                       // goes up on every step change, so a late camera start knows it is stale
let closeCam = Promise.resolve();      // the last camera closing; the next one waits for it
let camStop = null;
let helpTimer = null;

function closeStep() {
  stepRun++;
  clearTimeout(helpTimer);
  const stop = camStop; camStop = null;
  if (stop) closeCam = closeCam.then(stop).catch(() => {});
}
// Opens a camera once the previous one is closed. `open` returns a function that closes it.
function openCam(open, onError) {
  const mine = stepRun;
  const stale = () => mine !== stepRun;
  closeCam = closeCam.then(async () => {
    if (stale()) return;
    try {
      const stop = await open(stale);
      if (stale()) await stop(); else camStop = stop;
      keepLoud();
    } catch (e) { if (!stale()) onError(e); }
  });
}

const stepName = (s) => (s.type === 'pushups' ? `${s.goal} push-ups` : s.item.name);

function openStep() {
  closeStep();
  const step = run.steps[run.at];
  $('steps').replaceChildren(...run.steps.map((s, i) => el('li', i > run.at && s.type === 'scan' ? 'Item to fetch' : stepName(s), i < run.at ? 'ok' : i === run.at ? 'now' : '')));
  $('ringing').style.setProperty('--rise', run.at / run.steps.length);
  $('pushTask').classList.toggle('on', step.type === 'pushups');
  $('scanTask').classList.toggle('on', step.type === 'scan');
  hide('retryCam', true);
  $('wrongMsg').textContent = '';
  hide('swapBtn', true);
  if (step.type === 'pushups') openPushups(step); else openScan(step);
}

function finishStep() {
  run.at++;
  saveRun();
  if (run.at < run.steps.length) openStep(); else finish();
}

// ---------- Push-up step ----------
function paintCount(step) {
  $('camCount').textContent = $('noseCount').textContent = step.count;
  $('camGoal').textContent = 'of ' + step.goal;
  $('ringing').style.setProperty('--rise', (run.at + step.count / step.goal) / run.steps.length);
}
function addRep(step) {
  step.count++;
  saveRun();
  paintCount(step);
  $('cam').classList.add('hit');
  setTimeout(() => $('cam').classList.remove('hit'), 250);
  navigator.vibrate?.(60);
  if (step.count >= step.goal) finishStep();
}

function openPushups(step) {
  $('taskTitle').textContent = `Do ${step.goal} push-ups`;
  paintCount(step);
  if (step.nose) { showNose(); return; }
  $('taskHint').textContent = 'Lean the phone against something on the floor. Knees down is fine.';
  hide('cam', false); hide('noseBtn', true); hide('toCam', true); hide('toNose', true);
  const offerNose = () => {
    const before = step.count;
    helpTimer = setTimeout(() => { if (step.count === before) hide('toNose', false); else { hide('toNose', true); offerNose(); } }, 20000);
  };
  offerNose();
  openCam(
    (stale) => startPushupCamera(new PushupCounter(step.goal), () => { if (!stale()) addRep(step); }, stale),
    (err) => {   // no camera or no counter: the nose still works
      $('ringMsg').textContent = camErrorText(err);
      step.nose = true;
      showNose();
    },
  );
}

let lastTouch = 0;
function showNose() {
  $('taskHint').textContent = 'Put the phone flat on the floor under your face. Touch the circle with your nose each time you go down.';
  hide('cam', true); hide('noseBtn', false); hide('toNose', true); hide('toCam', false);
}
$('noseBtn').addEventListener('pointerdown', () => {
  const step = run?.steps[run.at], now = Date.now();
  if (step?.type !== 'pushups' || now - lastTouch < 900) return;   // one push-up can't be faster than this
  lastTouch = now;
  addRep(step);
});
$('toNose').addEventListener('click', () => { run.steps[run.at].nose = true; saveRun(); openStep(); });
$('toCam').addEventListener('click', () => { run.steps[run.at].nose = false; $('ringMsg').textContent = ''; saveRun(); openStep(); });

// ---------- Fetch-and-scan step ----------
const swapChoices = () => state.items.filter((i) => !run.steps.some((s) => s.item?.code === i.code));

function openScan(step) {
  const room = place(step.item);
  $('taskTitle').textContent = 'Go get: ' + step.item.name;
  $('taskHint').textContent = room ? `It's in: ${room}. Scan it to stop the alarm.` : 'Scan it to stop the alarm.';
  if (!run.swapped && swapChoices().length) helpTimer = setTimeout(() => hide('swapBtn', false), 30000);
  openScanCam();
}
function openScanCam() {
  const step = run.steps[run.at];
  hide('retryCam', true);
  $('ringMsg').textContent = '';
  openCam(async (stale) => {
    const sc = await startScanner('ringReader', (text) => { if (!stale()) onScan(step, text); });
    return () => stopScanner(sc);
  }, (err) => { $('ringMsg').textContent = camErrorText(err); hide('retryCam', false); });
}
let wrongTimer = null;
function onScan(step, text) {
  if (text === step.item.code) { finishStep(); return; }
  const other = state.items.find((i) => i.code === text);
  $('wrongMsg').textContent = other ? `That's ${other.name}. Keep looking.` : "That's not it. Keep looking.";
  clearTimeout(wrongTimer);
  wrongTimer = setTimeout(() => { $('wrongMsg').textContent = ''; }, 1800);
}
$('retryCam').addEventListener('click', openStep);
$('swapBtn').addEventListener('click', () => {
  const left = swapChoices();
  if (!left.length) return;
  run.swapped = true;
  run.steps[run.at].item = left[Math.floor(Math.random() * left.length)];
  saveRun();
  openStep();
});

// ---------- Finishing ----------
function endRun() {
  closeStep();
  clearInterval(watchdog);
  const ended = run;
  run = null;                          // before pause(), so nothing restarts the sound
  audio.pause();
  audio.currentTime = 0;
  freeScreen();
  return ended;
}
function finish() {
  const r = endRun(), now = new Date();
  const secs = Math.round((now - r.startedAt) / 1000);
  const reps = r.steps.reduce((n, s) => n + (s.count || 0), 0);
  const fetched = r.steps.filter((s) => s.type === 'scan').map((s) => s.item);
  if (!r.practice) {
    clearRun();
    if (fetched.length) state.lastCodes = fetched.map((i) => i.code);
    if (!wokeToday()) state.log = [...state.log, { day: dayKey(now), time: now.getTime(), secs, reps }].slice(-60);
    save();
  }
  $('doneTitle').textContent = r.practice ? 'Practice done.' : "You're up.";
  $('doneTime').textContent = fmtTime(now);
  $('doneDate').textContent = fmtDay(now);
  const stats = [[secs < 60 ? `${secs}s` : `${Math.floor(secs / 60)}m ${secs % 60}s`, 'to finish']];
  if (reps) stats.push([reps, 'push-ups']);
  if (fetched.length) stats.push([fetched.length, fetched.length === 1 ? 'item fetched' : 'items fetched']);
  $('doneStats').replaceChildren(...stats.map(([n, label]) => { const d = el('div'); d.append(el('dt', label), el('dd', n)); return d; }));
  show('done');
}
$('quitPractice').addEventListener('click', () => { endRun(); openHome(); });

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (run) { holdScreen(); keepLoud(); openStep(); }   // iOS turns the camera off in the background
  else paintHome();
});

// ---------- Home ----------
// Night until the alarm is started. Tapping START is what turns the app to morning.
function isNight() {
  if (!state.nightLook || !$('home').classList.contains('active')) return false;
  const h = new Date().getHours();
  return h >= 20 || (h < 10 && !wokeToday());
}
function paintLook() {
  const night = isNight();
  document.documentElement.classList.toggle('night', night);
  document.querySelector('meta[name=theme-color]').content = night ? '#0b1036' : $('setup').classList.contains('active') ? '#ffffff' : '#49b4f5';
}
function paintHome() {
  const now = new Date(), again = unfinishedRun(), can = ready() || !!again;
  $('homeDate').textContent = fmtDay(now);
  $('startBtn').disabled = !can;
  $('startBtn').classList.toggle('long', !!again);
  $('startBtn').firstElementChild.textContent = again ? 'KEEP GOING' : 'START';
  $('homeHint').textContent = !can ? 'Open Setup to choose what stops the alarm.'
    : again ? "You didn't finish. Tap to pick up where you stopped."
    : now.getHours() < 12 && wokeToday() ? "You're up. Nice work." : 'Tap when your alarm goes off.';

  const plan = [];
  if (pushupsOn()) plan.push(`${state.pushups.goal} push-ups, counted by the camera`);
  if (scansOn()) {
    const n = scanCount(), rooms = [...new Set(state.items.map(place).filter(Boolean))];
    plan.push(`Fetch and scan ${n} ${n === 1 ? 'item' : 'items'}` + (rooms.length === 1 ? ` from the ${rooms[0].toLowerCase()}` : ` of ${state.items.length} on your list`));
  } else if (state.scan.on) plan.push('Add things to fetch in Setup');
  $('planTitle').textContent = wokeToday() || now.getHours() >= 12 ? "Tomorrow's wake-up" : "This morning's wake-up";
  $('plan').replaceChildren(...plan.map((t, i) => { const li = el('li'); li.append(el('b', i + 1), el('span', t)); return li; }));

  $('week').replaceChildren(...[6, 5, 4, 3, 2, 1, 0].map((back) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back);
    const up = state.log.some((l) => l.day === dayKey(d));
    const cell = el('div', null, (up ? 'up ' : '') + (back ? '' : 'today'));
    cell.append(el('b'), d.toLocaleDateString([], { weekday: 'short' }));
    cell.setAttribute('aria-label', `${fmtDay(d)}: ${up ? 'got up' : 'no alarm finished'}`);
    return cell;
  }));
  paintLook();
}
function openHome() { show('home'); paintHome(); }

let minute = '';
function tick() {
  const t = fmtTime(new Date());
  $('clock').textContent = t.replace(/\s?[AP]M$/i, '');
  if (t !== minute) { minute = t; if (!run) paintHome(); }
}
setInterval(tick, 1000);

$('startBtn').addEventListener('click', () => begin(false));
$('practiceBtn').addEventListener('click', () => begin(true));
$('backBtn').addEventListener('click', openHome);
$('toSetup').addEventListener('click', openSetup);

// ---------- Setup ----------
function setStatus(msg, cls) { $('setupStatus').textContent = msg; $('setupStatus').className = cls || ''; }

function paintSetup() {
  $('pushOn').checked = state.pushups.on;
  $('scanOn').checked = state.scan.on;
  $('nightOn').checked = state.nightLook;
  $('pushRow').classList.toggle('off', !state.pushups.on);
  $('scanRow').classList.toggle('off', !state.scan.on);
  $('pushGoal').textContent = state.pushups.goal;
  $('scanGoal').textContent = state.scan.count;
  $('items').replaceChildren(...state.items.map((item) => {
    const li = el('li'), text = el('div', item.name), del = el('button', 'Remove');
    if (place(item)) text.append(el('span', place(item)));
    del.setAttribute('aria-label', 'Remove ' + item.name);
    del.addEventListener('click', () => {
      state.items = state.items.filter((i) => i !== item);
      save(); paintSetup();
    });
    li.append(text, del);
    return li;
  }));
  const n = state.items.length;
  $('itemsHint').textContent = !state.scan.on ? '' : n === 0 ? 'Scan the barcode on things you have to walk to, like olive oil in the kitchen.'
    : n < 3 ? "Add at least 3, so you can't guess which one it picks and keep it by the bed." : '';
}
function openSetup() {
  setStatus('');
  $('copyUrl').textContent = pageUrl;
  paintSetup();
  show('setup');
}
const pageUrl = location.origin + location.pathname.replace(/index\.html$/, '');
hide('homeIconNote', !(navigator.standalone || matchMedia('(display-mode: standalone)').matches));

$('pushOn').addEventListener('change', (e) => { state.pushups.on = e.target.checked; save(); paintSetup(); savePoseFiles(); });
$('scanOn').addEventListener('change', (e) => { state.scan.on = e.target.checked; save(); paintSetup(); });
$('nightOn').addEventListener('change', (e) => { state.nightLook = e.target.checked; save(); });
const bump = (id, obj, key, by, lo, hi) => $(id).addEventListener('click', () => { obj[key] = clamp(obj[key] + by, lo, hi); save(); paintSetup(); });
bump('pushLess', state.pushups, 'goal', -1, 1, 50);
bump('pushMore', state.pushups, 'goal', 1, 1, 50);
bump('scanLess', state.scan, 'count', -1, 1, 5);
bump('scanMore', state.scan, 'count', 1, 1, 5);

let setupRun = 0, setupScanner = null, setupCam = Promise.resolve(), newCode = null;

function endSetupScan() {
  setupRun++;
  const sc = setupScanner; setupScanner = null;
  setupCam = setupCam.then(() => stopScanner(sc));
  hide('setupReader', true); hide('cancelScanBtn', true); hide('addButtons', false);
}
function askName(code) {
  const same = state.items.find((i) => i.code === code);
  if (same) { setStatus(`That's already on your list as ${same.name}.`, 'bad'); return; }
  newCode = code;
  setStatus('Got it. What did you scan?', 'good');
  hide('itemForm', false); hide('addButtons', true); hide('cancelScanBtn', false);
  $('itemName').value = '';
  $('itemName').focus();
}
$('scanSetupBtn').addEventListener('click', () => {
  const mine = ++setupRun;
  hide('printArea', true); hide('addButtons', true); hide('setupReader', false); hide('cancelScanBtn', false);
  setStatus('Point the camera at the barcode.');
  setupCam = setupCam.then(async () => {
    if (mine !== setupRun) return;
    try {
      const sc = await startScanner('setupReader', (text) => {
        if (!text || mine !== setupRun) return;
        endSetupScan();
        askName(text);
      });
      if (mine === setupRun) setupScanner = sc; else await stopScanner(sc);
    } catch (e) { if (mine === setupRun) { endSetupScan(); setStatus(camErrorText(e), 'bad'); } }
  });
});
$('cancelScanBtn').addEventListener('click', () => { endSetupScan(); newCode = null; hide('itemForm', true); hide('printArea', true); setStatus(''); });
$('itemForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('itemName').value.trim();
  if (!name) { setStatus('Give it a name so you know what to look for.', 'bad'); return; }
  state.items.push({ code: newCode, name, room: $('itemRoom').value });
  newCode = null;
  save(); paintSetup();
  hide('itemForm', true); hide('cancelScanBtn', true); hide('addButtons', false);
  $('itemName').blur();
  setStatus(`${name} is on your list.`, 'good');
});
$('genBtn').addEventListener('click', async () => {
  try {
    await lib('lib/qrcode-generator.js');
    const code = 'WAKEUP-' + [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    const qr = qrcode(0, 'M'); qr.addData(code); qr.make();
    $('qrImg').src = qr.createDataURL(10, 2);
    hide('printArea', false);
    askName(code);
    setStatus('Here is your label. What will you tape it to?', 'good');
  } catch { setStatus("Couldn't make the label. Check your connection.", 'bad'); }
});
$('printBtn').addEventListener('click', () => window.print());
$('copyUrl').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(pageUrl); $('copyUrl').textContent = 'Copied'; setTimeout(() => { $('copyUrl').textContent = pageUrl; }, 1500); } catch { /* it is still readable */ }
});
$('soundTestBtn').addEventListener('click', () => {
  audio.currentTime = 0;
  audio.play().catch((e) => setStatus('Sound blocked: ' + e, 'bad'));
  setTimeout(() => { if (!loud()) audio.pause(); }, 3000);
});
$('setupDone').addEventListener('click', () => { endSetupScan(); newCode = null; hide('itemForm', true); hide('printArea', true); openHome(); });

// ---------- Keep a copy on the phone for mornings with no connection ----------
async function savePoseFiles() {
  if (!state.pushups.on || !('serviceWorker' in navigator)) return;
  await navigator.serviceWorker.ready;
  const name = (await caches.keys()).find((k) => k.startsWith('lib-v'));
  if (!name) return;
  const cache = await caches.open(name);
  for (const f of ['vision_bundle.mjs', 'vision_wasm_internal.js', 'vision_wasm_internal.wasm', 'pose_landmarker_lite.task']) {
    if (!(await cache.match('lib/mediapipe/' + f))) await cache.add('lib/mediapipe/' + f);
  }
}
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').then(savePoseFiles).catch(() => { /* works online without it */ });
}
navigator.storage?.persist?.().catch(() => {});

tick();
openHome();
if (!unfinishedRun() && !state.saved && !state.items.length) openSetup();   // first visit
