// Загрузка своего логотипа: файл → data URL, который хранится в наборе билетов.
//
// SVG остаётся как есть (вектор, обычно несколько килобайт; в <img> скрипты SVG
// не выполняются). Растр уменьшается до LOGO_MAX_PX по длинной стороне —
// фотографию логотипа на 5 МБ в запись класть незачем.

export const LOGO_MAX_PX = 1200;
export const LOGO_MAX_BYTES = 900_000;

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error || new Error('Не удалось прочитать файл'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Файл не похож на картинку'));
    img.src = src;
  });
}

export async function readLogoFile(file) {
  const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name || '');
  if (isSvg) {
    if (file.size > LOGO_MAX_BYTES) throw new Error('SVG слишком большой (больше 900 КБ)');
    return readAsDataUrl(file);
  }
  if (!/^image\//.test(file.type)) throw new Error('Нужна картинка: PNG, JPG, WebP или SVG');

  const img = await loadImage(await readAsDataUrl(file));
  const scale = Math.min(1, LOGO_MAX_PX / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  let data = canvas.toDataURL('image/png');
  if (data.length > LOGO_MAX_BYTES) {
    // Фото логотипа — в JPEG на белом фоне: прозрачность ему не нужна.
    const flat = document.createElement('canvas');
    flat.width = canvas.width;
    flat.height = canvas.height;
    const fctx = flat.getContext('2d');
    fctx.fillStyle = '#fff';
    fctx.fillRect(0, 0, flat.width, flat.height);
    fctx.drawImage(canvas, 0, 0);
    data = flat.toDataURL('image/jpeg', 0.88);
  }
  if (data.length > LOGO_MAX_BYTES) throw new Error('Картинка слишком большая даже после сжатия');
  return data;
}
