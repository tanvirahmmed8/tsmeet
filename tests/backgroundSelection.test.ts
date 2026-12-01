import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveBackgroundSelection } from '../lib/backgroundSelection';

test('Image selection without a saved image opens the picker instead of applying an empty image', () => {
  assert.deepEqual(resolveBackgroundSelection('image', null), { kind: 'pick-image' });
});

test('Image selection with an uploaded image uses that exact image', () => {
  assert.deepEqual(resolveBackgroundSelection('image', 'data:image/png;base64,selected'), {
    kind: 'apply', mode: 'image', imagePath: 'data:image/png;base64,selected',
  });
});

test('Blur and None do not depend on a previously uploaded image', () => {
  assert.deepEqual(resolveBackgroundSelection('blur', 'data:image/png;base64,old'), {
    kind: 'apply', mode: 'blur', imagePath: null,
  });
  assert.deepEqual(resolveBackgroundSelection('none', 'data:image/png;base64,old'), {
    kind: 'apply', mode: 'none', imagePath: null,
  });
});
