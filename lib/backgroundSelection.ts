export type BackgroundMode = 'none' | 'blur' | 'image';

export function resolveBackgroundSelection(mode: BackgroundMode, imagePath: string | null) {
  if (mode === 'image' && !imagePath) return { kind: 'pick-image' as const };
  return {
    kind: 'apply' as const,
    mode,
    imagePath: mode === 'image' ? imagePath : null,
  };
}
