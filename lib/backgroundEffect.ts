/**
 * Same-origin URL of the MediaPipe WASM fileset copied by
 * scripts/copy-mediapipe-assets.cjs. The library's default is a jsDelivr URL,
 * which the page CSP (script-src 'self') blocks.
 */
export const MEDIAPIPE_TASKS_VISION_WASM_PATH = '/mediapipe/tasks-vision/wasm';

export type BackgroundEffectOptions =
  | { mode: 'disabled' }
  | { mode: 'background-blur'; blurRadius: number }
  | { mode: 'virtual-background'; imagePath: string };

interface BackgroundEffectAdapter<TTrack, TProcessor> {
  create(options: BackgroundEffectOptions): TProcessor;
  attach(track: TTrack, processor: TProcessor): Promise<void>;
  switchTo(processor: TProcessor, options: BackgroundEffectOptions): Promise<void>;
  isAttached(track: TTrack, processor: TProcessor): boolean;
}

/** A LiveKit processor belongs to one camera track, not to the room. */
export class BackgroundEffectManager<TTrack, TProcessor> {
  private attached: { track: TTrack; processor: TProcessor } | null = null;
  private pending: Promise<void> = Promise.resolve();
  private generation = 0;

  constructor(private readonly adapter: BackgroundEffectAdapter<TTrack, TProcessor>) {}

  apply(track: TTrack, options: BackgroundEffectOptions): Promise<void> {
    const generation = this.generation;
    const operation = this.pending.then(async () => {
      if (generation !== this.generation) return;
      if (this.attached?.track === track && this.adapter.isAttached(track, this.attached.processor)) {
        await this.adapter.switchTo(this.attached.processor, options);
      } else if (options.mode !== 'disabled') {
        const processor = this.adapter.create(options);
        await this.adapter.attach(track, processor);
        if (generation === this.generation) this.attached = { track, processor };
      }
    });
    this.pending = operation.catch(() => undefined);
    return operation;
  }

  reset(): void {
    this.generation += 1;
    this.attached = null;
  }
}
