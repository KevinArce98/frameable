import { renderHero } from './hero.mjs';
import { COLORS } from './theme.mjs';
import { textPath } from './type.mjs';

export const SOCIAL = { width: 1280, height: 640 };

const LINES = ['Drag, resize, rotate and snap', 'for React and Vue. Headless.'];

export function renderSocial() {
  const { width, height } = SOCIAL;
  const text = LINES.map((line, index) => {
    const { d } = textPath(line, {
      x: width / 2,
      y: 532 + index * 56,
      size: 46,
      width: 96,
      weight: 640,
      align: 'middle',
    });
    return `<path d="${d}" fill="${COLORS.stage}"/>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="${COLORS.ink}"/><rect width="${width}" height="40" fill="${COLORS.ruler}"/>${renderHero({ animated: false })}${text}</svg>`;
}
