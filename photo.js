const MAX_ORIGINAL = 3 * 1024 * 1024;
const MAX_PIXELS = 16_000_000; // iPhones can't draw a larger canvas

async function toJpeg(img, maxEdge, maxBytes) {
  const { naturalWidth: w, naturalHeight: h } = img;
  let scale = Math.min(1, maxEdge / Math.max(w, h), Math.sqrt(MAX_PIXELS / (w * h)));
  for (;;) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.92, 0.85, 0.78]) {
      const blob = await new Promise(done => canvas.toBlob(done, 'image/jpeg', quality));
      if (!blob) throw new Error('This phone could not process that photo');
      if (blob.size <= maxBytes) return blob;
    }
    scale *= 0.85;
  }
}

// The file to keep, plus two small copies without the photo's location data.
export async function prepare(file) {
  const img = new Image();
  img.src = URL.createObjectURL(file);
  try {
    await img.decode().catch(() => { throw new Error("That file can't be opened as a photo. Try a JPEG or PNG."); });
    const keepAsIs = file.size <= MAX_ORIGINAL && ['image/jpeg', 'image/png', 'image/webp'].includes(file.type);
    return {
      pixels: img.naturalWidth * img.naturalHeight,
      original: keepAsIs ? file : await toJpeg(img, Infinity, MAX_ORIGINAL),
      gallery: await toJpeg(img, 1600, 250 * 1024),
      thumb: await toJpeg(img, 640, 60 * 1024), // also what the gallery shows,
    };
  } finally {
    URL.revokeObjectURL(img.src);
  }
}
