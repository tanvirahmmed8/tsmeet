import assert from 'node:assert/strict';
import test from 'node:test';
import { getVideoPublishPolicy } from '../lib/videoCodecPolicy';

test('uses VP9 SVC with VP8 backup when the publisher supports VP9', () => {
  assert.deepEqual(getVideoPublishPolicy(true), {
    videoCodec: 'vp9',
    backupCodec: true,
    backupCodecPolicy: 'prefer-regression',
    scalabilityMode: 'L3T3_KEY',
  });
});

test('uses plain VP8 without requesting an unsupported VP9 backup', () => {
  assert.deepEqual(getVideoPublishPolicy(false), {
    videoCodec: 'vp8',
    backupCodec: false,
  });
});
