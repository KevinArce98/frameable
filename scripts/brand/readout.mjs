import { textPath } from './type.mjs';

const ROW = 40;

export function renderReadout(parts, { animator, colors, size, baseline, left, center, id }) {
  const { states } = animator;
  const cell = size * 0.65;
  const quiet = { size, width: 88, weight: 420 };
  const strong = { size, width: 88, weight: 720 };
  const glyphs = new Map();
  const nodes = [];
  let x = 0;
  let openGroups = 0;

  const glyphId = character => {
    if (!glyphs.has(character)) glyphs.set(character, `${id}${glyphs.size}`);
    return glyphs.get(character);
  };

  const writeText = text => {
    const { d, length } = textPath(text, { ...quiet, x });
    nodes.push(`<path d="${d}" fill="${colors.quiet}"/>`);
    x += length;
  };

  const writeCell = read => {
    const characters = [...new Set(states.map(read))];
    const uses = characters
      .map((character, row) =>
        character === ' ' ? '' : `<use href="#${glyphId(character)}" y="${row * ROW}"/>`
      )
      .join('');
    const roll = animator.discrete(
      'transform',
      state => `0 ${-characters.indexOf(read(state)) * ROW}`,
      { type: 'translate', every: 2 }
    );
    nodes.push(`<g transform="translate(${x.toFixed(1)} 0)"><g>${uses}${roll}</g></g>`);
    x += cell;
  };

  const writeNumber = ({ read, align = 'end' }) => {
    const digits = state => String(Math.round(read(state)) || 0);
    const longest = Math.max(...states.map(state => digits(state).length));
    const pad = align === 'end' ? 'padStart' : 'padEnd';
    for (let i = 0; i < longest; i++) writeCell(state => digits(state)[pad](longest)[i]);
    if (align === 'end') return;
    const unused = state => `${Math.round((digits(state).length - longest) * cell * 10) / 10} 0`;
    const closeGap = animator.discrete('transform', unused, { type: 'translate', every: 2 });
    nodes.push(`<g transform="translate(${unused(states[0])})">${closeGap}`);
    openGroups += 1;
  };

  for (const part of parts) {
    if (typeof part === 'string') writeText(part);
    else writeNumber(part);
  }

  const start = center === undefined ? left : center - x / 2;
  const defs = [...glyphs]
    .map(([character, glyph]) => {
      const { d } = textPath(character, { ...strong, x: cell / 2, align: 'middle' });
      return `<path id="${glyph}" d="${d}" fill="${colors.ink}"/>`;
    })
    .join('');
  return `<defs>${defs}<clipPath id="${id}row"><rect y="${-ROW * 0.7}" width="${Math.ceil(x + cell)}" height="${ROW}"/></clipPath></defs><g transform="translate(${start.toFixed(1)} ${baseline})" clip-path="url(#${id}row)">${nodes.join('')}${'</g>'.repeat(openGroups)}</g>`;
}
