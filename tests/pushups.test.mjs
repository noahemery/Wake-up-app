// Run with: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readPose, PushupCounter } from '../pushups.js';

const pose = (elbow, over = {}) => ({ side: 0, elbow, tilt: 15, handsBelow: true, ...over });

// Plays elbow angles at 12 frames a second, moving smoothly between them.
function play(counter, stops, over) {
  let t = play.t ?? 0;
  for (let i = 1; i < stops.length; i++) {
    for (let k = 0; k < 10; k++) counter.update(pose(stops[i - 1] + (stops[i] - stops[i - 1]) * k / 9, over), t += 83);
  }
  play.t = t;
  return counter.count;
}

test('counts full push-ups', () => {
  assert.equal(play(new PushupCounter(10), [165, 80, 165, 80, 165, 80, 165]), 3);
});
test('ignores small bends', () => {
  assert.equal(play(new PushupCounter(10), [165, 135, 165, 130, 165]), 0);
});
test('needs straight arms before the first push-up', () => {
  assert.equal(play(new PushupCounter(10), [80, 165]), 0);
});
test('ignores bending your arms while standing or sitting up', () => {
  assert.equal(play(new PushupCounter(10), [165, 80, 165, 80, 165], { tilt: 85 }), 0);
});
test('ignores bending your arms while lying on your back', () => {
  assert.equal(play(new PushupCounter(10), [165, 80, 165], { handsBelow: false }), 0);
});
test('ignores a one-frame glitch', () => {
  const c = new PushupCounter(10);
  [165, 165, 165, 40, 165, 165, 165].forEach((e, i) => c.update(pose(e), i * 400));
  assert.equal(c.count, 0);
});
test('forgets a half push-up after losing sight of you', () => {
  const c = new PushupCounter(10);
  play(c, [165, 80]);
  c.update(null, play.t += 2000);
  assert.equal(play(c, [80, 165]), 0);
});
test('says when it is done', () => {
  const c = new PushupCounter(1);
  play(c, [165, 80, 165]);
  assert.equal(c.update(pose(165), play.t += 83).done, true);
});
test('reads the arm nearest the camera, and nothing when joints are hidden', () => {
  const at = (x, y, visibility) => ({ x, y, z: 0, visibility });
  const make = (seen) => {
    const p = Array.from({ length: 33 }, () => at(0, 0, 0));
    p[12] = at(0.5, 0.5, seen); p[14] = at(0.5, 0.6, seen); p[16] = at(0.5, 0.7, seen); p[24] = at(0.8, 0.55, seen);
    return p;
  };
  const r = readPose(make(0.9), make(0.9), 1);
  assert.equal(r.side, 1);
  assert.equal(Math.round(r.elbow), 180);
  assert.ok(r.tilt < 15 && r.handsBelow);
  assert.equal(readPose(make(0.2), make(0.2), 1), null);
});
