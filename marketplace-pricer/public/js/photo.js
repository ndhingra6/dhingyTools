// Shrinks a photo in the browser so it fits in local storage (and in the
// downloadable sale page): at most 640 px on the long side, as a JPEG.
import { MAX_PHOTO } from './store.js';

export async function shrinkPhoto(file) {
  if (!file || !/^image\//.test(file.type)) throw new Error('That file isn’t a picture.');
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('This picture couldn’t be read. Try a JPEG or PNG.'); });
  for (const [side, quality] of [[640, 0.78], [480, 0.7], [360, 0.62]]) {
    const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL('image/jpeg', quality);
    if (url.length <= MAX_PHOTO) return url;
  }
  throw new Error('This picture is too detailed to save. Try a smaller one.');
}
