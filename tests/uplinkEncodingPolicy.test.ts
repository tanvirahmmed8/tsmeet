import assert from 'node:assert/strict';
import test from 'node:test';
import {
  capEncodings,
  encodingsMatch,
  needsCaptureUpgrade,
  planSenderCaps,
  type EncodingCaps,
} from '../lib/uplinkEncodingPolicy';

// LiveKit presets for a 1280×720 capture published with layers [h180, h360].
const ORIGINAL_720: EncodingCaps[] = [
  { rid: 'q', scaleResolutionDownBy: 4, maxBitrate: 160_000, maxFramerate: 20 },
  { rid: 'h', scaleResolutionDownBy: 2, maxBitrate: 450_000, maxFramerate: 20 },
  { rid: 'f', scaleResolutionDownBy: 1, maxBitrate: 1_700_000, maxFramerate: 30 },
];
const heightOf = (e: EncodingCaps, capture = 720) => capture / (e.scaleResolutionDownBy ?? 1);

test('Excellent restores LiveKit originals exactly', () => {
  assert.deepEqual(capEncodings(ORIGINAL_720, 'excellent', 720), ORIGINAL_720);
});

test('Good caps every layer at 360p and 24 fps without touching layer count', () => {
  const capped = capEncodings(ORIGINAL_720, 'good', 720);
  assert.equal(capped.length, 3);
  assert.ok(capped.every((e) => heightOf(e) <= 360 && (e.maxFramerate ?? 30) <= 24));
  // The top layer borrows the 360p layer's budget instead of keeping 1.7 Mbps.
  assert.deepEqual(capped[2], { rid: 'f', scaleResolutionDownBy: 2, maxBitrate: 450_000, maxFramerate: 20 });
  assert.deepEqual(capped[0], ORIGINAL_720[0]);
});

test('Poor caps at 180p and 15 fps with frame-rate-scaled budgets (previous 320×180@15 target)', () => {
  const capped = capEncodings(ORIGINAL_720, 'poor', 720);
  assert.ok(capped.every((e) => heightOf(e) <= 180 && e.maxFramerate === 15));
  assert.deepEqual(capped.map((e) => e.maxBitrate), [120_000, 120_000, 120_000]);
});

test('Critical caps at 180p and 10 fps', () => {
  const capped = capEncodings(ORIGINAL_720, 'critical', 720);
  assert.ok(capped.every((e) => heightOf(e) <= 180 && e.maxFramerate === 10));
  assert.deepEqual(capped.map((e) => e.maxBitrate), [80_000, 80_000, 80_000]);
});

test('A capture already at or below the target height is only frame-rate capped', () => {
  const lowCapture: EncodingCaps[] = [{ rid: 'f', scaleResolutionDownBy: 1, maxBitrate: 160_000, maxFramerate: 20 }];
  assert.deepEqual(capEncodings(lowCapture, 'poor', 180), [{ rid: 'f', scaleResolutionDownBy: 1, maxBitrate: 120_000, maxFramerate: 15 }]);
});

test('A single-layer 720p publish uses LiveKit preset budgets, not pixel scaling', () => {
  const single: EncodingCaps[] = [{ scaleResolutionDownBy: 1, maxBitrate: 1_700_000, maxFramerate: 30 }];
  assert.deepEqual(capEncodings(single, 'good', 720), [{ scaleResolutionDownBy: 2, maxBitrate: 450_000, maxFramerate: 24 }]);
  assert.deepEqual(capEncodings(single, 'poor', 720), [{ scaleResolutionDownBy: 4, maxBitrate: 120_000, maxFramerate: 15 }]);
  assert.deepEqual(capEncodings(single, 'critical', 720), [{ scaleResolutionDownBy: 4, maxBitrate: 80_000, maxFramerate: 10 }]);
  assert.deepEqual(capEncodings(single, 'excellent', 720), single);
});

test('SVC encodings are never resolution-scaled', () => {
  const svc: EncodingCaps[] = [{ scalabilityMode: 'L3T3_KEY', maxBitrate: 1_700_000, maxFramerate: 30 }];
  const capped = capEncodings(svc, 'poor', 720);
  assert.equal(capped[0].scaleResolutionDownBy, undefined);
  assert.equal(capped[0].maxFramerate, 15);
});

test('Capping is idempotent: a sender that already carries the caps needs no write', () => {
  const first = planSenderCaps(undefined, ORIGINAL_720, 'poor', 720);
  assert.equal(first.needsWrite, true);
  const afterWrite = { ...first.state, applied: first.desired };
  const second = planSenderCaps(afterWrite, first.desired, 'poor', 720);
  assert.equal(second.needsWrite, false);
  assert.deepEqual(second.state.originals, ORIGINAL_720);
});

test('Recovering to excellent from caps restores the original encodings', () => {
  const poor = planSenderCaps(undefined, ORIGINAL_720, 'poor', 720);
  const state = { ...poor.state, applied: poor.desired };
  const back = planSenderCaps(state, poor.desired, 'excellent', 720);
  assert.equal(back.needsWrite, true);
  assert.ok(encodingsMatch(back.desired, ORIGINAL_720));
});

test('If LiveKit rewrites encodings (e.g. device switch), the new values become the baseline', () => {
  const poor = planSenderCaps(undefined, ORIGINAL_720, 'poor', 720);
  const state = { ...poor.state, applied: poor.desired };
  const rewritten: EncodingCaps[] = [{ rid: 'q', scaleResolutionDownBy: 2, maxBitrate: 160_000, maxFramerate: 20 }, { rid: 'f', scaleResolutionDownBy: 1, maxBitrate: 450_000, maxFramerate: 20 }];
  const plan = planSenderCaps(state, rewritten, 'excellent', 360);
  assert.deepEqual(plan.state.originals, rewritten);
  assert.equal(plan.needsWrite, false);
});

test('Capped values are never mistaken for originals when nothing else wrote the sender', () => {
  const poor = planSenderCaps(undefined, ORIGINAL_720, 'poor', 720);
  const state = { ...poor.state, applied: poor.desired };
  const good = planSenderCaps(state, poor.desired, 'good', 720);
  assert.deepEqual(good.state.originals, ORIGINAL_720);
});

test('Only a low capture with an excellent target asks for the one-time upgrade restart', () => {
  assert.equal(needsCaptureUpgrade('excellent', 180), true);
  assert.equal(needsCaptureUpgrade('excellent', 720), false);
  assert.equal(needsCaptureUpgrade('excellent', 680), false);
  assert.equal(needsCaptureUpgrade('poor', 180), false);
  assert.equal(needsCaptureUpgrade('excellent', undefined), false);
});
