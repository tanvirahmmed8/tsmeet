'use client';

/** Largest edge kept for a virtual-background image; camera output is at most 720p. */
const MAX_EDGE = 1280;
const JPEG_QUALITY = 0.85;

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => (typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Unreadable image')));
    reader.onerror = () => reject(reader.error || new Error('Unreadable image'));
    reader.readAsDataURL(file);
  });
}

/**
 * Downscales an uploaded background to at most 1280 px and re-encodes it as JPEG,
 * so it fits in localStorage (about 100–300 KB instead of several MB) and costs
 * less to composite. Falls back to the original file if the browser cannot decode it.
 */
export async function prepareBackgroundImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file for the background');
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas unavailable');
    context.fillStyle = '#000';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return canvas.toDataURL('image/jpeg', JPEG_QUALITY);
  } catch {
    return readAsDataUrl(file);
  }
}
