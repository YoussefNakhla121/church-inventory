import imageCompression from 'browser-image-compression';

/** Shrink a photo in the browser (≈300 KB, 1200 px) and return a data URL for upload. */
export async function compressToDataUrl(file) {
  const small = await imageCompression(file, { maxSizeMB: 0.3, maxWidthOrHeight: 1200, useWebWorker: true, fileType: 'image/jpeg', initialQuality: 0.82 });
  return imageCompression.getDataUrlFromFile(small);
}
