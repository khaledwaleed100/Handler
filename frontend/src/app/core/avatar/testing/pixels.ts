/**
 * Helpers for the avatar tests that look at real drawn pictures. They only run where the test
 * browser can do 3D; elsewhere those tests are marked pending instead of failing.
 */
export const hasWebGL = () => {
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; }
};

/** The pixels of a picture (a data URL), at its own size. */
export const pixelsOf = (url: string): Promise<ImageData> => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0);
    resolve(ctx.getImageData(0, 0, c.width, c.height));
  };
  img.onerror = () => reject(new Error('picture did not load'));
  img.src = url;
});

/** The mean colour (0–255 per channel) of a square patch centred at fractions (fx, fy) of the picture. */
export const patch = (px: ImageData, fx: number, fy: number, size = 6) => {
  const cx = Math.round(px.width * fx), cy = Math.round(px.height * fy);
  let r = 0, g = 0, b = 0, n = 0;
  for (let y = cy - (size >> 1); y < cy + (size >> 1); y++) {
    for (let x = cx - (size >> 1); x < cx + (size >> 1); x++) {
      const i = (y * px.width + x) * 4;
      r += px.data[i]; g += px.data[i + 1]; b += px.data[i + 2]; n++;
    }
  }
  return { r: r / n, g: g / n, b: b / n };
};

type Rgb = { r: number; g: number; b: number };

export const hexRgb = (hex: string): Rgb => {
  const n = parseInt(hex.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
};

/** WCAG relative luminance (0–1). */
export const luminance = ({ r, g, b }: Rgb) => {
  const lin = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};

/** Hue in degrees and HSL saturation (0–1). */
export const hueSat = ({ r, g, b }: Rgb) => {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { hue: (h * 60 + 360) % 360, sat: s };
};

export const hueGap = (a: number, b: number) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
