import assert from 'node:assert/strict';
import test from 'node:test';
import { describeRequestTime, latestRequest, trackFirstSeen, waitingSummary } from '../lib/meetingRequests';

test('First-seen times are kept for live requests and dropped when a request is resolved', () => {
  const first = trackFirstSeen({}, ['join:a'], 1000);
  assert.deepEqual(first, { 'join:a': 1000 });
  const second = trackFirstSeen(first, ['join:a', 'unmute:b'], 5000);
  assert.deepEqual(second, { 'join:a': 1000, 'unmute:b': 5000 });
  assert.deepEqual(trackFirstSeen(second, ['unmute:b'], 9000), { 'unmute:b': 5000 });
});

test('Unchanged request keys return the same object so React state does not churn', () => {
  const current = { 'join:a': 1000 };
  assert.equal(trackFirstSeen(current, ['join:a'], 2000), current);
});

test('The newest request is the last one appended', () => {
  assert.equal(latestRequest([]), null);
  assert.deepEqual(latestRequest([{ id: 1 }, { id: 2 }]), { id: 2 });
});

test('Waiting summary counts join and unmute requests for badges and accessible names', () => {
  assert.deepEqual(waitingSummary(0, 0), { total: 0, text: '' });
  assert.deepEqual(waitingSummary(2, 0), { total: 2, text: '2 waiting to join' });
  assert.deepEqual(waitingSummary(1, 1), { total: 2, text: '1 waiting to join, 1 unmute request' });
  assert.deepEqual(waitingSummary(0, 3), { total: 3, text: '3 unmute requests' });
});

test('Request time replaces the raw socket id with a readable time', () => {
  assert.equal(describeRequestTime(undefined), 'Waiting');
  assert.equal(describeRequestTime(Date.UTC(2026, 11, 1, 9, 5), { locale: 'en-US', timeZone: 'UTC' }), 'Asked at 9:05 AM');
});
