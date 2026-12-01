import assert from 'node:assert/strict';
import test from 'node:test';
import { BackgroundEffectManager, type BackgroundEffectOptions } from '../lib/backgroundEffect';

class FakeTrack {
  processor: FakeProcessor | null = null;
  attachCount = 0;

  async setProcessor(processor: FakeProcessor) {
    this.attachCount += 1;
    this.processor = processor;
  }
}

class FakeProcessor {
  constructor(public options: BackgroundEffectOptions) {}

  async switchTo(options: BackgroundEffectOptions) {
    this.options = options;
  }
}

const adapter = {
  create: (options: BackgroundEffectOptions) => new FakeProcessor(options),
  attach: (track: FakeTrack, processor: FakeProcessor) => track.setProcessor(processor),
  switchTo: (processor: FakeProcessor, options: BackgroundEffectOptions) => processor.switchTo(options),
  isAttached: (track: FakeTrack, processor: FakeProcessor) => track.processor === processor,
};

test('switches blur to the selected image on the current camera track', async () => {
  const manager = new BackgroundEffectManager(adapter);
  const camera = new FakeTrack();

  await manager.apply(camera, { mode: 'background-blur', blurRadius: 12 });
  await manager.apply(camera, { mode: 'virtual-background', imagePath: 'data:image/png;base64,abc' });

  assert.equal(camera.attachCount, 1);
  assert.deepEqual(camera.processor?.options, { mode: 'virtual-background', imagePath: 'data:image/png;base64,abc' });
});

test('attaches a fresh processor when the camera track is replaced', async () => {
  const manager = new BackgroundEffectManager(adapter);
  const firstCamera = new FakeTrack();
  const replacementCamera = new FakeTrack();

  await manager.apply(firstCamera, { mode: 'background-blur', blurRadius: 12 });
  await manager.apply(replacementCamera, { mode: 'virtual-background', imagePath: 'data:image/png;base64,new' });

  assert.equal(firstCamera.attachCount, 1);
  assert.equal(replacementCamera.attachCount, 1);
  assert.notEqual(firstCamera.processor, replacementCamera.processor);
  assert.deepEqual(replacementCamera.processor?.options, { mode: 'virtual-background', imagePath: 'data:image/png;base64,new' });
});

test('disabling and re-enabling an effect keeps the same processor attached', async () => {
  const manager = new BackgroundEffectManager(adapter);
  const camera = new FakeTrack();

  await manager.apply(camera, { mode: 'background-blur', blurRadius: 12 });
  await manager.apply(camera, { mode: 'disabled' });
  assert.deepEqual(camera.processor?.options, { mode: 'disabled' });
  await manager.apply(camera, { mode: 'background-blur', blurRadius: 12 });

  assert.equal(camera.attachCount, 1);
  assert.deepEqual(camera.processor?.options, { mode: 'background-blur', blurRadius: 12 });
});

test('discarding a disconnected track does not reuse its destroyed processor', async () => {
  const manager = new BackgroundEffectManager(adapter);
  const oldCamera = new FakeTrack();
  const newCamera = new FakeTrack();

  await manager.apply(oldCamera, { mode: 'background-blur', blurRadius: 12 });
  manager.reset();
  await manager.apply(newCamera, { mode: 'background-blur', blurRadius: 12 });

  assert.equal(newCamera.attachCount, 1);
  assert.notEqual(oldCamera.processor, newCamera.processor);
});

test('reattaches when LiveKit destroyed a processor on the same track', async () => {
  const manager = new BackgroundEffectManager(adapter);
  const camera = new FakeTrack();

  await manager.apply(camera, { mode: 'background-blur', blurRadius: 12 });
  const destroyedProcessor = camera.processor;
  camera.processor = null;
  await manager.apply(camera, { mode: 'virtual-background', imagePath: 'data:image/png;base64,new' });

  assert.equal(camera.attachCount, 2);
  assert.notEqual(camera.processor, destroyedProcessor);
  assert.deepEqual((camera.processor as FakeProcessor | null)?.options, { mode: 'virtual-background', imagePath: 'data:image/png;base64,new' });
});
