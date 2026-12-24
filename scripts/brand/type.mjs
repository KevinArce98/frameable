import { createRequire } from 'node:module';
import * as fontkit from 'fontkit';

const require = createRequire(import.meta.url);
const font = fontkit.openSync(
  require.resolve('@fontsource-variable/anybody/files/anybody-latin-standard-normal.woff2')
);

const COMMANDS = {
  moveTo: 'M',
  lineTo: 'L',
  quadraticCurveTo: 'Q',
  bezierCurveTo: 'C',
  closePath: 'Z',
};

const NARROWEST = 50;
const WIDEST = 150;

function outline(text, { width, weight }) {
  const run = font.getVariation({ wdth: width, wght: weight }).layout(text);
  const commands = [];
  let cursor = 0;
  run.glyphs.forEach((glyph, index) => {
    for (const { command, args } of glyph.path.commands) {
      const points = args.map((value, i) => (i % 2 === 0 ? value + cursor : -value));
      commands.push({ letter: COMMANDS[command], points });
    }
    cursor += run.positions[index].xAdvance;
  });
  return { commands, advance: cursor };
}

function extent(commands, axis) {
  const values = commands.flatMap(({ points }) => points.filter((_, i) => i % 2 === axis));
  return { min: Math.min(...values), max: Math.max(...values) };
}

function toPath(commands, project) {
  return commands
    .map(({ letter, points }) => letter + points.map((value, i) => project(value, i % 2)).join(' '))
    .join('');
}

const short = value => String(Math.round(value * 10) / 10);

export function textPath(text, { x = 0, y = 0, size, width = 100, weight = 500, align = 'start' }) {
  const { commands, advance } = outline(text, { width, weight });
  const scale = size / font.unitsPerEm;
  const length = advance * scale;
  const start = x - { start: 0, middle: length / 2, end: length }[align];
  return {
    d: toPath(commands, (value, axis) => short(value * scale + (axis === 0 ? start : y))),
    length,
  };
}

export function createFittedText(text, weight) {
  const narrow = outline(text, { width: NARROWEST, weight }).commands;
  const wide = outline(text, { width: WIDEST, weight }).commands;
  const narrowX = extent(narrow, 0);
  const wideX = extent(wide, 0);
  const rise = extent(narrow, 1);
  const narrowLength = narrowX.max - narrowX.min;
  const wideLength = wideX.max - wideX.min;

  return ({ width, height }) => {
    const scale = height / (rise.max - rise.min);
    const stretch = (width / scale - narrowLength) / (wideLength - narrowLength);
    if (stretch < 0 || stretch > 1)
      throw new Error(`"${text}" cannot fill ${width} x ${height}: stretch ${stretch.toFixed(2)}`);
    const blended = narrow.map(({ letter, points }, c) => ({
      letter,
      points: points.map((value, i) => value + (wide[c].points[i] - value) * stretch),
    }));
    const left = extent(blended, 0).min;
    return toPath(blended, (value, axis) =>
      short(
        axis === 0 ? (value - left) * scale - width / 2 : (value - rise.min) * scale - height / 2
      )
    );
  };
}
