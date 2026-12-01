import type { BackgroundMode } from './backgroundSelection';

/**
 * The background effect a user chose, remembered per user (not per room) so it
 * survives a page reload and carries into the next meeting, like other meeting
 * apps. Stored only in this browser's localStorage.
 */
export interface BackgroundPreference {
  mode: BackgroundMode;
  /** Kept even while mode is none/blur so "Image" can be re-selected after reload. */
  image: string | null;
}

const MODES: readonly BackgroundMode[] = ['none', 'blur', 'image'];
export const EMPTY_BACKGROUND_PREFERENCE: BackgroundPreference = { mode: 'none', image: null };

export function backgroundPreferenceKey(userId: string): string {
  return `tsmeet:background:${userId}`;
}

/** Validates stored JSON. An image mode without a usable image falls back to none. */
export function parseBackgroundPreference(raw: string | null): BackgroundPreference | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object') return null;
    const { mode, image } = value as Partial<BackgroundPreference>;
    if (!mode || !MODES.includes(mode)) return null;
    const safeImage = typeof image === 'string' && image.startsWith('data:image/') ? image : null;
    return { mode: mode === 'image' && !safeImage ? 'none' : mode, image: safeImage };
  } catch {
    return null;
  }
}

type PreferenceStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** localStorage, or undefined when unavailable (SSR, or access blocked by privacy settings). */
export function browserLocalStorage(): PreferenceStorage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

/**
 * Merges and saves. If the image exceeds the storage quota, the mode is still
 * saved without the image (an image mode then degrades to none on reload).
 * Returns what was actually stored, or null if storage is unavailable.
 */
export function saveBackgroundPreference(
  storage: PreferenceStorage | undefined,
  userId: string,
  updates: Partial<BackgroundPreference>,
): BackgroundPreference | null {
  if (!storage || !userId) return null;
  const key = backgroundPreferenceKey(userId);
  let current = EMPTY_BACKGROUND_PREFERENCE;
  try {
    current = parseBackgroundPreference(storage.getItem(key)) ?? EMPTY_BACKGROUND_PREFERENCE;
  } catch {
    // Unreadable storage: overwrite with the update below.
  }
  const next: BackgroundPreference = { ...current, ...updates };
  try {
    storage.setItem(key, JSON.stringify(next));
    return next;
  } catch {
    const withoutImage: BackgroundPreference = { mode: next.mode === 'image' ? 'none' : next.mode, image: null };
    try {
      storage.setItem(key, JSON.stringify(withoutImage));
      return withoutImage;
    } catch {
      return null;
    }
  }
}

export function loadBackgroundPreference(storage: PreferenceStorage | undefined, userId: string): BackgroundPreference | null {
  if (!storage || !userId) return null;
  try {
    return parseBackgroundPreference(storage.getItem(backgroundPreferenceKey(userId)));
  } catch {
    return null;
  }
}
