const MAX_W = 1024;
const RATIO = 4 / 3;
const QUALITY = 0.72;

let stream = null;

export const hasCamera = () => !!navigator.mediaDevices?.getUserMedia;

export async function startCamera(video, facingMode = 'environment') {
  stopCamera();
  stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: facingMode }, width: { ideal: 1600 }, height: { ideal: 1200 } },
    audio: false
  });
  video.srcObject = stream;
  video.setAttribute('playsinline', '');
  video.muted = true;
  await video.play();
  return stream;
}

export function stopCamera() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
}

function drawCover(canvas, source, sw, sh) {
  const outW = Math.min(MAX_W, sw);
  const outH = Math.round(outW / RATIO);
  canvas.width = outW;
  canvas.height = outH;
  const srcRatio = sw / sh;
  let cw = sw, ch = sh, cx = 0, cy = 0;
  if (srcRatio > RATIO) { cw = sh * RATIO; cx = (sw - cw) / 2; } else { ch = sw / RATIO; cy = (sh - ch) / 2; }
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, cx, cy, cw, ch, 0, 0, outW, outH);
}

function toBlob(canvas, type, q) {
  return new Promise((resolve) => canvas.toBlob(resolve, type, q));
}

async function compress(canvas) {
  let blob = await toBlob(canvas, 'image/webp', QUALITY);
  if (!blob || blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', QUALITY + 0.06);
  return blob;
}

export async function captureFrame(video, canvas) {
  const w = video.videoWidth, h = video.videoHeight;
  if (!w || !h) throw new Error('Câmera ainda não está pronta.');
  drawCover(canvas, video, w, h);
  const blob = await compress(canvas);
  return { blob, width: canvas.width, height: canvas.height, originalBytes: w * h * 4, bytes: blob.size };
}

export async function fromFile(file, canvas) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => createImageBitmap(file));
  drawCover(canvas, bmp, bmp.width, bmp.height);
  bmp.close?.();
  const blob = await compress(canvas);
  return { blob, width: canvas.width, height: canvas.height, originalBytes: file.size, bytes: blob.size };
}

export async function paintBlob(blob, canvas) {
  const bmp = await createImageBitmap(blob);
  drawCover(canvas, bmp, bmp.width, bmp.height);
  bmp.close?.();
}

export const kb = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
