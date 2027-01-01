// Картинка чертежа: SVG → PNG, скачать, положить в буфер обмена.

const PNG_WIDTH = 2000; // хватает и на слайд, и на печать в полстраницы

/** Размер из самого SVG (viewBox), чтобы обрезанный чертёж не исказился. */
export function svgSize(svg) {
  const m = /viewBox="[-\d.]+ [-\d.]+ ([\d.]+) ([\d.]+)"/.exec(String(svg));
  const [width, height] = m ? [Number(m[1]), Number(m[2])] : [0, 0];
  return width > 0 && height > 0 ? { width, height } : null;
}

/** Строка SVG → Blob PNG на белом фоне. */
export async function svgToPngBlob(svg, { targetWidth = PNG_WIDTH } = {}) {
  const size = svgSize(svg);
  if (!size) throw new Error('У чертежа нет размеров');
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Чертёж не превратился в картинку'));
      el.src = url;
    });
    const k = targetWidth / size.width;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(size.width * k);
    canvas.height = Math.round(size.height * k);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Браузер не отдал картинку');
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Картинку — в буфер. Принимает ОБЕЩАНИЕ картинки: Safari разрешает запись
 * только прямо из нажатия, ждать готовую картинку до вызова нельзя.
 */
export async function copyPng(pending) {
  const unsupported = () => Object.assign(new Error('clipboard'), {
    userText: 'Браузер не даёт скопировать картинку — скачайте PNG',
  });
  if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
    Promise.resolve(pending).catch(() => {});
    throw unsupported();
  }
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': pending })]);
  } catch (e) {
    console.warn('copyPng', e);
    throw unsupported();
  }
}

export function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
