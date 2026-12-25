import {
  center,
  fromViewport,
  move,
  screenDeltaToSurface,
} from '../../packages/core/dist/index.js';
import { surfaceToScreen } from '../../packages/core/dist/internal.js';
import { EASES, createAnimator, sampleTimeline } from './motion.mjs';
import { renderReadout } from './readout.mjs';
import { COLORS, HANDLE_SIZE, MUTED, cursorShape } from './theme.mjs';
import { textPath } from './type.mjs';

const PANEL = { width: 628, height: 372 };
const GAP = 24;
const READOUT = 64;
const INSET = 32;
const VIEWPORT = { zoom: 2, pan: { x: 0, y: 0 } };
const BOX = { x: 24, y: 45, width: 80, height: 50, rotation: 0 };
const DRAG = { x: 150, y: 36 };
const DRAGGED_AT = 3;

const matrix = fromViewport(VIEWPORT);
const grabbed = surfaceToScreen(center(BOX), matrix);

const converted = delta => move(BOX, screenDeltaToSurface(delta, matrix));
const unconverted = delta => move(BOX, delta);

function createScript() {
  const at = progress => {
    const delta = { x: DRAG.x * progress, y: DRAG.y * progress };
    return { delta, pointer: { x: grabbed.x + delta.x, y: grabbed.y + delta.y } };
  };
  return [
    { seconds: 0.9, ease: EASES.hold, at: () => at(0) },
    { seconds: 1.7, ease: EASES.drag, at },
    { seconds: 1.5, ease: EASES.hold, at: () => at(1) },
    { seconds: 1.1, ease: EASES.drag, at: progress => at(1 - progress) },
    { seconds: 0.3, ease: EASES.hold, at: () => at(0) },
  ];
}

const distance = ({ x, y }) => Math.hypot(x, y);

function panel({ title, colors, place, id, animator, resting }) {
  const { zoom } = VIEWPORT;
  const corner = state => {
    const { x, y } = surfaceToScreen(place(state.delta), matrix);
    return [x, y];
  };
  const middle = state => surfaceToScreen(center(place(state.delta)), matrix);
  const travelled = state => {
    const { x, y } = middle(state);
    return distance({ x: x - grabbed.x, y: y - grabbed.y });
  };
  const pointer = state => [state.pointer.x, state.pointer.y];
  const width = BOX.width * zoom;
  const height = BOX.height * zoom;
  const handles = [
    [0, 0],
    [width, 0],
    [0, height],
    [width, height],
  ]
    .map(
      ([x, y]) =>
        `<rect x="${x - HANDLE_SIZE / 2}" y="${y - HANDLE_SIZE / 2}" width="${HANDLE_SIZE}" height="${HANDLE_SIZE}" rx="3" fill="${colors.stage}" stroke="${colors.ink}" stroke-width="2.5"/>`
    )
    .join('');
  const end = {
    x1: state => state.pointer.x,
    y1: state => state.pointer.y,
    x2: state => middle(state).x,
    y2: state => middle(state).y,
  };
  const drift = Object.entries(end);
  const strays = travelled(resting) > distance(DRAG) + 1;
  const error = strays
    ? `<line ${drift.map(([name, read]) => `${name}="${read(resting)}"`).join(' ')} stroke="${colors.guide}" stroke-width="3">${drift.map(([name, read]) => animator.attribute(name, read)).join('')}</line><circle r="5" cx="${end.x2(resting)}" cy="${end.y2(resting)}" fill="${colors.guide}">${animator.attribute('cx', end.x2)}${animator.attribute('cy', end.y2)}</circle>`
    : '';
  return [
    `<clipPath id="${id}plate"><rect width="${PANEL.width}" height="${PANEL.height}" rx="18"/></clipPath>`,
    `<g clip-path="url(#${id}plate)">`,
    `<rect width="${PANEL.width}" height="${PANEL.height}" fill="${colors.stage}"/>`,
    `<g transform="translate(${corner(resting).join(' ')})">${animator.transform('translate', corner)}<rect width="${width}" height="${height}" fill="${colors.fill}" stroke="${colors.ink}" stroke-width="2.5"/>${handles}</g>`,
    error,
    `<rect y="${PANEL.height - READOUT}" width="${PANEL.width}" height="${READOUT}" fill="${colors.strip}"/>`,
    `<path d="${textPath(title, { x: INSET, y: 50, size: 30, width: 92, weight: 680 }).d}" fill="${colors.ink}"/>`,
    `<path d="${textPath('200%', { x: PANEL.width - INSET, y: 50, size: 30, width: 88, weight: 420, align: 'end' }).d}" fill="${colors.quiet}"/>`,
    renderReadout(
      [
        'pointer ',
        { read: state => distance(state.delta), align: 'start' },
        ' px, box ',
        { read: travelled, align: 'start' },
        ' px',
      ],
      { animator, colors, size: 27, baseline: PANEL.height - READOUT / 2 + 9, left: INSET, id }
    ),
    `<g transform="translate(${pointer(resting).join(' ')})">${animator.transform('translate', pointer)}${cursorShape}</g>`,
    `</g>`,
  ].join('');
}

export function renderZoom({ animated }) {
  const timeline = sampleTimeline(createScript());
  const animator = createAnimator(timeline, { animated, stillAt: DRAGGED_AT });
  const resting = animator.states[0];
  const width = PANEL.width * 2 + GAP;
  const shared = { animator, resting: animated ? timeline.knots[2].state : resting };
  const left = panel({
    ...shared,
    title: 'Pointer delta added to x',
    colors: MUTED,
    place: unconverted,
    id: 'a',
  });
  const right = panel({
    ...shared,
    title: 'Same drag with frameable',
    colors: COLORS,
    place: converted,
    id: 'b',
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${PANEL.height}" width="${width}" height="${PANEL.height}" role="img" aria-label="The same drag on a canvas at 200%, with and without frameable">${left}<g transform="translate(${PANEL.width + GAP} 0)">${right}</g></svg>`;
}
