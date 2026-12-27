/**
 * Client-side HTML5 Canvas image compression utility.
 * Resizes images to a maximum width of 1080px and compresses them to WebP
 * targeting ~150 KB before uploading directly to Cloudflare R2.
 */

const DEFAULT_MAX_WIDTH = 1080;
const TARGET_SIZE_BYTES = 150 * 1024; // ~150 KB target

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode image file.'));
    };
    img.src = objectUrl;
  });
}

function canvasToWebPBlob(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('WebP compression failed in this browser.'));
          return;
        }
        resolve(blob);
      },
      'image/webp',
      quality
    );
  });
}

export async function compressImageToWebP(
  file,
  { maxWidth = DEFAULT_MAX_WIDTH, targetBytes = TARGET_SIZE_BYTES } = {}
) {
  const img = await loadImage(file);

  const scale = img.naturalWidth > maxWidth ? maxWidth / img.naturalWidth : 1;
  let width = Math.max(1, Math.round(img.naturalWidth * scale));
  let height = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('HTML5 Canvas 2D context is unavailable.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);

  // Iteratively step down WebP quality until close to ~150 KB
  let quality = 0.84;
  let blob = await canvasToWebPBlob(canvas, quality);

  while (blob.size > targetBytes && quality > 0.36) {
    quality = Math.max(0.36, quality - 0.1);
    blob = await canvasToWebPBlob(canvas, quality);
  }

  // If still oversized (extremely detailed photo), gently downscale once more
  if (blob.size > targetBytes * 1.35 && width > 720) {
    const secondScale = 720 / width;
    width = Math.round(width * secondScale);
    height = Math.round(height * secondScale);
    canvas.width = width;
    canvas.height = height;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);
    blob = await canvasToWebPBlob(canvas, 0.72);
    quality = 0.72;
  }

  const baseName = (file.name || 'upload').replace(/\.[^.]+$/, '');
  const compressedFile = new File([blob], `${baseName}.webp`, { type: 'image/webp' });
  const savingsPercent =
    file.size > 0 ? Math.max(0, Math.round(((file.size - blob.size) / file.size) * 100)) : 0;

  return {
    blob,
    file: compressedFile,
    originalBytes: file.size,
    compressedBytes: blob.size,
    width,
    height,
    quality: Math.round(quality * 100),
    savingsPercent,
    mimeType: 'image/webp',
    previewUrl: URL.createObjectURL(blob),
  };
}
