// Turns body positions from the camera into a push-up count.
// No page or camera code in here, so it can be tested with plain numbers.

// Where each joint sits in the list MediaPipe returns: [left, right].
const SHOULDER = [11, 12], ELBOW = [13, 14], WRIST = [15, 16], HIP = [23, 24];

const DOWN_ANGLE = 120;     // the elbow must bend at least this far (degrees)
const UP_ANGLE = 135;       // and open back up at least this far
const TRAVEL = 35;          // and move at least this much each way
const MAX_TILT = 50;        // degrees between the torso and the floor
const MIN_SEEN = 0.5;       // how sure the model must be about a joint
const MIN_REP_MS = 500;     // faster than this is noise, not a push-up
const LOST_MS = 1500;       // out of view or out of position this long resets the rep

function angle(a, b, c) {
  const u = [a[0] - b[0], a[1] - b[1]], v = [c[0] - b[0], c[1] - b[1]];
  const len = Math.hypot(...u) * Math.hypot(...v);
  const cos = len ? (u[0] * v[0] + u[1] * v[1]) / len : -1;
  return Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI;
}

// `points` are positions in the picture, `world` are the same joints in metres.
// `aspect` is picture width / height. Returns null when the arm and hip on the side
// facing the camera can't be seen.
//
// The elbow angle comes from the picture and not from `world`: on test clips of people
// far from the camera, the model's guess at depth hid half of the push-ups.
export function readPose(points, world, aspect) {
  if (!points || !world) return null;
  const sure = (side) => Math.min(...[SHOULDER, ELBOW, WRIST, HIP].map((j) => points[j[side]].visibility ?? 0));
  const side = sure(0) >= sure(1) ? 0 : 1;
  if (sure(side) < MIN_SEEN) return null;
  const s = world[SHOULDER[side]], w = world[WRIST[side]], h = world[HIP[side]];
  const flat = (joint) => [points[joint[side]].x * aspect, points[joint[side]].y];
  const torso = Math.hypot(s.x - h.x, s.y - h.y, s.z - h.z) || 1;
  return {
    side,
    elbow: angle(flat(SHOULDER), flat(ELBOW), flat(WRIST)),
    tilt: Math.asin(Math.min(1, Math.abs(s.y - h.y) / torso)) * 180 / Math.PI,
    handsBelow: w.y > s.y,          // y grows downward
  };
}

const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];

export class PushupCounter {
  constructor(goal) {
    this.goal = goal;
    this.count = 0;
    this.lastRep = -Infinity;
    this.reset();
  }

  reset() {
    this.phase = 'find';            // find > up > down > up ...
    this.recent = [];               // last 3 elbow angles; their median drops one-frame glitches
    this.top = -Infinity;           // straightest the arm got on the way down
    this.bottom = Infinity;         // most bent it got on the way up
    this.goodAt = null;
  }

  // Feed one camera frame. Returns { count, phase, counted, done }.
  update(pose, now) {
    const inPosition = !!pose && pose.tilt <= MAX_TILT && pose.handsBelow;
    if (!inPosition) {
      if (this.goodAt === null || now - this.goodAt > LOST_MS) this.reset();
      return this.state(false);
    }
    this.goodAt = now;
    this.recent = [...this.recent, pose.elbow].slice(-3);
    const elbow = median(this.recent);

    if (this.phase === 'find') {
      // Lying on the floor doesn't start a rep. Straight arms do.
      if (elbow >= UP_ANGLE) { this.phase = 'up'; this.top = elbow; }
    } else if (this.phase === 'up') {
      this.top = Math.max(this.top, elbow);
      if (elbow <= DOWN_ANGLE && this.top - elbow >= TRAVEL) { this.phase = 'down'; this.bottom = elbow; }
    } else {
      this.bottom = Math.min(this.bottom, elbow);
      if (elbow >= UP_ANGLE && elbow - this.bottom >= TRAVEL) {
        this.phase = 'up';
        this.top = elbow;
        if (now - this.lastRep >= MIN_REP_MS) {
          this.count++;
          this.lastRep = now;
          return this.state(true);
        }
      }
    }
    return this.state(false);
  }

  state(counted) {
    return { count: this.count, phase: this.phase, counted, done: this.count >= this.goal };
  }
}
