import assert from 'node:assert/strict';
import test from 'node:test';
import {
  backgroundPreferenceKey,
  loadBackgroundPreference,
  parseBackgroundPreference,
  saveBackgroundPreference,
} from '../lib/backgroundPreferences';

function memoryStorage(quotaBytes = Infinity) {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (value.length > quotaBytes) throw new Error('QuotaExceededError');
      data.set(key, value);
    },
  };
}

const IMAGE = 'data:image/jpeg;base64,AAAA';

test('Blur survives a reload for the same user', () => {
  const storage = memoryStorage();
  saveBackgroundPreference(storage, '7', { mode: 'blur' });
  assert.deepEqual(loadBackgroundPreference(storage, '7'), { mode: 'blur', image: null });
  assert.equal(loadBackgroundPreference(storage, '8'), null);
});

test('Image and mode are merged, and the image is kept while blur is selected', () => {
  const storage = memoryStorage();
  saveBackgroundPreference(storage, '7', { image: IMAGE });
  saveBackgroundPreference(storage, '7', { mode: 'image' });
  assert.deepEqual(loadBackgroundPreference(storage, '7'), { mode: 'image', image: IMAGE });
  saveBackgroundPreference(storage, '7', { mode: 'blur' });
  assert.deepEqual(loadBackgroundPreference(storage, '7'), { mode: 'blur', image: IMAGE });
});

test('Clearing the image while in image mode degrades to none on reload', () => {
  const storage = memoryStorage();
  saveBackgroundPreference(storage, '7', { mode: 'image', image: IMAGE });
  saveBackgroundPreference(storage, '7', { image: null });
  assert.deepEqual(loadBackgroundPreference(storage, '7'), { mode: 'none', image: null });
});

test('An image over the storage quota still saves the mode without the image', () => {
  const storage = memoryStorage(80);
  const big = `data:image/jpeg;base64,${'A'.repeat(200)}`;
  const stored = saveBackgroundPreference(storage, '7', { mode: 'image', image: big });
  assert.deepEqual(stored, { mode: 'none', image: null });
  assert.deepEqual(loadBackgroundPreference(storage, '7'), { mode: 'none', image: null });
});

test('Invalid or foreign stored values are rejected', () => {
  assert.equal(parseBackgroundPreference(null), null);
  assert.equal(parseBackgroundPreference('not json'), null);
  assert.equal(parseBackgroundPreference(JSON.stringify({ mode: 'sparkles' })), null);
  assert.deepEqual(
    parseBackgroundPreference(JSON.stringify({ mode: 'image', image: 'https://evil.test/x.png' })),
    { mode: 'none', image: null },
  );
  assert.equal(backgroundPreferenceKey('7'), 'tsmeet:background:7');
});

test('Unavailable storage is a no-op, not an error', () => {
  assert.equal(saveBackgroundPreference(undefined, '7', { mode: 'blur' }), null);
  assert.equal(loadBackgroundPreference(undefined, '7'), null);
});
