// Photo mode's output: a PNG of the stage, downloaded or handed to the phone's share sheet.
export const PHOTO_NAME = 'despiece.png';

/** Can this browser share a PNG file? @param {Navigator} [browser] */
export function canSharePhoto(browser = navigator) {
  try {
    return Boolean(browser.canShare?.({ files: [new File([], PHOTO_NAME, { type: 'image/png' })] }));
  } catch {
    return false;
  }
}

/** @param {Blob} blob */
export function downloadPhoto(blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = PHOTO_NAME;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Resolves false when the visitor closes the share sheet. @param {Blob} blob @param {Navigator} [browser] */
export async function sharePhoto(blob, browser = navigator) {
  try {
    await browser.share({ files: [new File([blob], PHOTO_NAME, { type: 'image/png' })], title: 'Despiece' });
    return true;
  } catch (error) {
    if (error?.name === 'AbortError') return false;
    throw error;
  }
}
