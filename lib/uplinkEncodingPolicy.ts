import type { NetworkTier } from './mediaNetworkPolicy';

/**
 * Uplink adaptation without restarting the camera.
 *
 * Restarting the capture on every tier change re-opens the camera, restarts any
 * background processor (MediaPipe), and makes LiveKit recompute the track's
 * simulcast encodings for the new size while the sender keeps the original
 * layer count, after which dynacast logs "encodings mismatch" and stops
 * toggling layers. Instead, keep the capture and cap each simulcast layer on
 * the RTCRtpSender. LiveKit's dynacast only flips `encoding.active` (outside
 * Firefox), so these caps survive its updates; `active` is never touched here.
 */
export interface EncodingCaps {
  rid?: string;
  scaleResolutionDownBy?: number;
  maxBitrate?: number;
  maxFramerate?: number;
  scalabilityMode?: string;
}

/** Same targets the previous capture restarts used (320×180@15 for poor, etc.). */
export const UPLINK_TIER_TARGETS: Record<NetworkTier, { maxHeight: number | null; maxFramerate: number | null }> = {
  excellent: { maxHeight: null, maxFramerate: null },
  good: { maxHeight: 360, maxFramerate: 24 },
  poor: { maxHeight: 180, maxFramerate: 15 },
  critical: { maxHeight: 180, maxFramerate: 10 },
};

/**
 * Budgets for a layer that has no lower simulcast layer at its new size to borrow
 * from (single-layer publishes). Values are livekit-client's 16:9 VideoPresets;
 * pixel-proportional scaling starves small resolutions and Chrome then drops
 * resolution further (measured: 135p at 53 kbps instead of 180p).
 */
const PRESET_BUDGETS: readonly { height: number; maxBitrate: number; maxFramerate: number }[] = [
  { height: 90, maxBitrate: 90_000, maxFramerate: 20 },
  { height: 180, maxBitrate: 160_000, maxFramerate: 20 },
  { height: 216, maxBitrate: 180_000, maxFramerate: 20 },
  { height: 360, maxBitrate: 450_000, maxFramerate: 20 },
  { height: 540, maxBitrate: 800_000, maxFramerate: 25 },
  { height: 720, maxBitrate: 1_700_000, maxFramerate: 30 },
  { height: 1080, maxBitrate: 3_000_000, maxFramerate: 30 },
];

function presetBudgetFor(height: number) {
  return PRESET_BUDGETS.find((preset) => preset.height >= height - 1) ?? PRESET_BUDGETS[PRESET_BUDGETS.length - 1];
}

/** Capture height at or above which no upgrade restart is needed for the excellent tier. */
export const FULL_QUALITY_CAPTURE_HEIGHT = 720;
const DEFAULT_FRAMERATE = 30;
const SCALE_EPSILON = 0.01;

const scaleOf = (encoding: EncodingCaps) => encoding.scaleResolutionDownBy ?? 1;

/**
 * Computes capped encodings from the encodings LiveKit originally set.
 * The excellent tier returns the originals unchanged.
 */
export function capEncodings(originals: readonly EncodingCaps[], tier: NetworkTier, captureHeight: number): EncodingCaps[] {
  const target = UPLINK_TIER_TARGETS[tier];
  // SVC packs layers into one encoding; resolution scaling would change every layer, so only cap frame rate.
  const svc = originals.some((encoding) => Boolean(encoding.scalabilityMode));
  const minScale = !svc && target.maxHeight !== null && captureHeight > target.maxHeight
    ? captureHeight / target.maxHeight
    : 1;

  return originals.map((original) => {
    const baseScale = scaleOf(original);
    const scale = Math.max(baseScale, minScale);
    const downscaled = scale > baseScale + SCALE_EPSILON;
    // A layer pushed down onto a lower layer's resolution borrows that layer's
    // budget; pixel-proportional scaling underestimates small resolutions.
    const donor = downscaled
      ? originals.find((candidate) => Math.abs(scaleOf(candidate) - scale) < SCALE_EPSILON && candidate.maxBitrate !== undefined)
      : undefined;

    // Bitrate budget and the frame rate it was sized for.
    let maxBitrate = original.maxBitrate;
    let budgetFps = original.maxFramerate ?? DEFAULT_FRAMERATE;
    if (downscaled && donor) {
      maxBitrate = donor.maxBitrate;
      budgetFps = donor.maxFramerate ?? DEFAULT_FRAMERATE;
    } else if (downscaled && maxBitrate !== undefined) {
      const preset = presetBudgetFor(captureHeight / scale);
      maxBitrate = Math.min(maxBitrate, preset.maxBitrate);
      budgetFps = preset.maxFramerate;
    }

    let maxFramerate = downscaled && donor ? donor.maxFramerate : original.maxFramerate;
    if (target.maxFramerate !== null && (maxFramerate ?? DEFAULT_FRAMERATE) > target.maxFramerate) {
      maxFramerate = target.maxFramerate;
    }
    // Fewer frames need less bitrate; never raise a budget.
    if (maxBitrate !== undefined && maxFramerate !== undefined && maxFramerate < budgetFps) {
      maxBitrate = Math.round(maxBitrate * (maxFramerate / budgetFps));
    }

    return {
      ...original,
      scaleResolutionDownBy: downscaled ? scale : original.scaleResolutionDownBy,
      maxBitrate,
      maxFramerate,
    };
  });
}

/** Compares only the fields this policy writes (plus rid/count), tolerating float noise. */
export function encodingsMatch(a: readonly EncodingCaps[], b: readonly EncodingCaps[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((left, index) => {
    const right = b[index];
    return (left.rid ?? '') === (right.rid ?? '')
      && Math.abs(scaleOf(left) - scaleOf(right)) < SCALE_EPSILON
      && left.maxBitrate === right.maxBitrate
      && left.maxFramerate === right.maxFramerate;
  });
}

const SNAPSHOT_FIELDS = ['rid', 'scaleResolutionDownBy', 'maxBitrate', 'maxFramerate', 'scalabilityMode'] as const;

/** Copies only the fields this policy reads or writes, omitting ones the sender left unset. */
export function snapshotEncodings(encodings: readonly EncodingCaps[]): EncodingCaps[] {
  return encodings.map((encoding) => {
    const copy: EncodingCaps = {};
    for (const field of SNAPSHOT_FIELDS) {
      if (encoding[field] !== undefined) (copy as Record<string, unknown>)[field] = encoding[field];
    }
    return copy;
  });
}

/**
 * Per-sender bookkeeping. `originals` are LiveKit's values; `applied` is what
 * this policy last wrote. If the sender no longer matches `applied`, LiveKit
 * rewrote the encodings (dimension change, device switch, Firefox layer
 * toggling), so the current values become the new originals.
 */
export interface SenderCapState {
  originals: EncodingCaps[];
  applied: EncodingCaps[];
}

export function planSenderCaps(
  state: SenderCapState | undefined,
  current: readonly EncodingCaps[],
  tier: NetworkTier,
  captureHeight: number,
): { state: SenderCapState; desired: EncodingCaps[]; needsWrite: boolean } {
  const snapshot = snapshotEncodings(current);
  const base: SenderCapState = state && encodingsMatch(snapshot, state.applied)
    ? state
    : { originals: snapshot, applied: snapshot };
  const desired = capEncodings(base.originals, tier, captureHeight);
  return { state: base, desired, needsWrite: !encodingsMatch(snapshot, desired) };
}

/** Only a capture started below full quality (Low data mode at join) needs one restart to recover. */
export function needsCaptureUpgrade(tier: NetworkTier, captureHeight: number | undefined): boolean {
  return tier === 'excellent' && captureHeight !== undefined && captureHeight > 0
    && captureHeight < FULL_QUALITY_CAPTURE_HEIGHT * 0.9;
}
