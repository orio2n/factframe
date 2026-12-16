import { didYouMean } from './suggest.js';

// Export formats. Sizes are CSS pixels; `scale` is the device pixel ratio used for PNG.
// `base` is the slide font-size every block is sized from (in em), `pad` the slide margin.
export const FORMATS = {
  'linkedin-portrait': {
    width: 1080, height: 1350, scale: 1, base: 30, pad: 84, minFontPx: 22, maxWords: 90,
    label: 'LinkedIn carousel / Instagram portrait 4:5 (1080×1350)',
  },
  square: {
    width: 1080, height: 1080, scale: 1, base: 30, pad: 80, minFontPx: 22, maxWords: 70,
    label: 'Square post 1:1 (1080×1080)',
  },
  story: {
    width: 1080, height: 1920, scale: 1, base: 32, pad: 96, minFontPx: 24, maxWords: 90,
    label: 'Story / Reel 9:16 (1080×1920)',
  },
  'slide-16x9': {
    width: 1920, height: 1080, scale: 1, base: 30, pad: 96, minFontPx: 20, maxWords: 110,
    label: 'Presentation slide 16:9 (1920×1080)',
  },
  'a4-portrait': {
    width: 794, height: 1123, scale: 3, base: 12, pad: 44, minFontPx: 8, maxWords: 420,
    label: 'Printable A4 portrait (PNG ≈ 290 dpi, vector PDF)',
  },
};

export function getFormat(name) {
  const format = FORMATS[name];
  if (!format) {
    throw new Error(`Unknown format "${name}". ${didYouMean(name, Object.keys(FORMATS))}Available formats: ${Object.keys(FORMATS).join(', ')}.`);
  }
  return { name, ...format };
}
