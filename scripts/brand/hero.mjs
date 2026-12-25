import {
  aabb,
  center,
  handlePosition,
  HANDLES,
  localToSurface,
  move,
  resize,
  rotationFromPointer,
  runSnappers,
  snapToBounds,
} from '../../packages/core/dist/index.js';
import { rotateVector } from '../../packages/core/dist/internal.js';
import { EASES, createAnimator, sampleTimeline } from './motion.mjs';
import { renderReadout } from './readout.mjs';
import { COLORS, HANDLE_SIZE, cursorShape } from './theme.mjs';
import { createFittedText } from './type.mjs';

const CANVAS = { width: 1280, height: 452 };
const RULER = 24;
const READOUT = 72;
const STAGE = {
  x: 0,
  y: 0,
  width: CANVAS.width - RULER,
  height: CANVAS.height - RULER - READOUT,
  rotation: 0,
};
const HOME = { x: 148, y: 103, width: 960, height: 150, rotation: 0 };
const PADDING = 20;
const ROTATE_OFFSET = 40;
const SNAP_THRESHOLD = 10;
const OUTSIDE = { x: STAGE.width - 150, y: CANVAS.height + 40 };

const between = (from, to, progress) => ({
  x: from.x + (to.x - from.x) * progress,
  y: from.y + (to.y - from.y) * progress,
});

const rotateHandle = frame => localToSurface(frame, { x: 0, y: -frame.height / 2 - ROTATE_OFFSET });

function createScript(squeeze) {
  const steps = [];
  let frame = HOME;
  let pointer = OUTSIDE;

  const add = (seconds, ease, change) => {
    const start = { frame, pointer, guides: [], active: null };
    const at = progress => ({ ...start, ...change(progress) });
    steps.push({ seconds, ease, at });
    ({ frame, pointer } = at(1));
  };

  const wait = (seconds, state = {}) => add(seconds, EASES.hold, () => state);

  const reach = (seconds, target) => {
    const from = pointer;
    add(seconds, EASES.travel, progress => ({ pointer: between(from, target, progress) }));
  };

  const dragHandle = (seconds, handle, change) => {
    const initial = frame;
    const from = pointer;
    const delta = rotateVector(change, initial.rotation);
    add(seconds, EASES.drag, progress => {
      const moved = { x: delta.x * progress, y: delta.y * progress };
      return {
        active: handle,
        pointer: { x: from.x + moved.x, y: from.y + moved.y },
        frame: resize(initial, { handle, delta: moved }),
      };
    });
  };

  const turn = (seconds, degrees) => {
    const initial = frame;
    const from = pointer;
    const origin = center(initial);
    const arm = { x: from.x - origin.x, y: from.y - origin.y };
    add(seconds, EASES.drag, progress => {
      const swung = rotateVector(arm, degrees * progress);
      const current = { x: origin.x + swung.x, y: origin.y + swung.y };
      return {
        active: 'rotate',
        pointer: current,
        frame: rotationFromPointer(initial, from, current),
      };
    });
  };

  const dragHome = (seconds, miss) => {
    const initial = frame;
    const from = pointer;
    const delta = { x: HOME.x - initial.x + miss.x, y: HOME.y - initial.y + miss.y };
    const snapToCenter = snapToBounds(STAGE, { edges: false });
    add(seconds, EASES.drag, progress => {
      const moved = { x: delta.x * progress, y: delta.y * progress };
      const snapped = runSnappers(move(initial, moved), [snapToCenter], {
        kind: 'move',
        threshold: SNAP_THRESHOLD,
      });
      return {
        active: 'move',
        pointer: { x: from.x + moved.x, y: from.y + moved.y },
        frame: snapped.frame,
        guides: snapped.guides,
      };
    });
    return runSnappers(move(initial, delta), [snapToCenter], {
      kind: 'move',
      threshold: SNAP_THRESHOLD,
    }).guides;
  };

  wait(1.2);
  reach(0.9, handlePosition(frame, 'se'));
  wait(0.15, { active: 'se' });
  dragHandle(1.5, 'se', squeeze);
  wait(0.3);
  reach(0.6, rotateHandle(frame));
  wait(0.1, { active: 'rotate' });
  turn(1.1, -6);
  wait(0.3);
  reach(0.6, handlePosition(frame, 'se'));
  wait(0.1, { active: 'se' });
  dragHandle(1.6, 'se', { x: -squeeze.x, y: -squeeze.y });
  wait(0.3);
  reach(0.6, rotateHandle(frame));
  wait(0.1, { active: 'rotate' });
  turn(1, 6);
  wait(0.2);
  reach(0.5, { x: center(frame).x + 150, y: center(frame).y + 20 });
  wait(0.1, { active: 'move' });
  const guides = dragHome(1.2, { x: 6, y: -5 });
  wait(0.7, { active: 'move', guides });
  wait(0.3);
  reach(0.9, OUTSIDE);
  wait(0.3);
  return steps;
}

function readout(animator) {
  const field = (name, align) => ({ read: state => state.frame[name], align });
  return renderReadout(
    [
      '{ x: ',
      field('x'),
      ', y: ',
      field('y'),
      ', width: ',
      field('width'),
      ', height: ',
      field('height'),
      ', rotation: ',
      field('rotation', 'start'),
      ' }',
    ],
    {
      animator,
      colors: COLORS,
      size: 27,
      baseline: CANVAS.height - READOUT / 2 + 9,
      center: CANVAS.width / 2,
      id: 'n',
    }
  );
}

function rulers(animator, home) {
  const ticks = length => {
    let short = '';
    let long = '';
    for (let at = 20; at < length; at += 20) {
      if (at % 100 === 0) long += `M${at} 0V${-RULER * 0.62}`;
      else short += `M${at} 0V${-RULER * 0.28}`;
    }
    return `<path d="${short}${long}" stroke="${COLORS.tick}" stroke-width="1.5" fill="none"/>`;
  };
  const span = (start, length) => {
    const box = state => aabb(state.frame);
    const first = box(home);
    return `<rect x="${first[start]}" y="${-RULER}" width="${first[length]}" height="${RULER}" fill="${COLORS.span}">${animator.attribute('x', state => box(state)[start])}${animator.attribute('width', state => box(state)[length])}</rect>`;
  };
  return [
    `<rect x="${-RULER}" y="${-RULER}" width="${CANVAS.width}" height="${RULER}" fill="${COLORS.ruler}"/>`,
    `<rect x="${-RULER}" y="0" width="${RULER}" height="${STAGE.height}" fill="${COLORS.ruler}"/>`,
    span('x', 'width'),
    ticks(STAGE.width),
    `<g transform="matrix(0 1 1 0 0 0)">${span('y', 'height')}${ticks(STAGE.height)}</g>`,
  ].join('');
}

function selection(animator, home, name) {
  const fitted = createFittedText(name, 800);
  const wordmark = ({ frame }) =>
    fitted({ width: frame.width - 2 * PADDING, height: frame.height - 2 * PADDING });
  const { width, height } = home.frame;
  const middle = state => {
    const { x, y } = center(state.frame);
    return [x, y];
  };
  const sizes = [
    animator.attribute('x', state => -state.frame.width / 2),
    animator.attribute('y', state => -state.frame.height / 2),
    animator.attribute('width', state => state.frame.width),
    animator.attribute('height', state => state.frame.height),
  ].join('');

  const local = handle => state => {
    const upright = { ...state.frame, x: -state.frame.width / 2, y: -state.frame.height / 2 };
    const point = handlePosition({ ...upright, rotation: 0 }, handle);
    return [point.x, point.y];
  };
  const knob = (name, position, shape) => {
    const fill = animator.discrete('fill', state =>
      state.active === name ? COLORS.ink : COLORS.stage
    );
    return `<g transform="translate(${position(home).join(' ')})">${animator.transform('translate', position)}${shape(fill)}</g>`;
  };
  const style = `fill="${COLORS.stage}" stroke="${COLORS.ink}" stroke-width="2.5"`;
  const square = fill =>
    `<rect x="${-HANDLE_SIZE / 2}" y="${-HANDLE_SIZE / 2}" width="${HANDLE_SIZE}" height="${HANDLE_SIZE}" rx="3" ${style}>${fill}</rect>`;
  const round = fill => `<circle r="${HANDLE_SIZE / 2}" ${style}>${fill}</circle>`;

  return `<g transform="translate(${middle(home).join(' ')})">${animator.transform('translate', middle)}<g>${animator.transform('rotate', state => [state.frame.rotation])}<rect x="${-width / 2}" y="${-height / 2}" width="${width}" height="${height}" fill="${COLORS.fill}" stroke="${COLORS.ink}" stroke-width="2.5">${sizes}</rect><path fill="${COLORS.ink}" d="${wordmark(home)}">${animator.eased('d', wordmark)}</path>${HANDLES.map(handle => knob(handle, local(handle), square)).join('')}${knob('rotate', state => [0, -state.frame.height / 2 - ROTATE_OFFSET], round)}</g></g>`;
}

function guides(animator) {
  const line = (axis, d) => {
    const opacity = animator.discrete('opacity', state =>
      state.guides.some(guide => guide.axis === axis) ? 1 : 0
    );
    return `<path d="${d}" stroke="${COLORS.guide}" stroke-width="2.5" opacity="0">${opacity}</path>`;
  };
  return (
    line('x', `M${STAGE.width / 2} 0V${STAGE.height}`) +
    line('y', `M0 ${STAGE.height / 2}H${STAGE.width}`)
  );
}

function cursor(animator, home) {
  const position = state => [state.pointer.x, state.pointer.y];
  return `<g transform="translate(${position(home).join(' ')})">${animator.transform('translate', position)}${cursorShape}</g>`;
}

export function renderHero({ animated, name = 'frameable', squeeze = { x: -340, y: 30 } }) {
  const timeline = sampleTimeline(createScript(squeeze));
  const home = timeline.samples[0].state;
  const animator = createAnimator(timeline, { animated });
  const { width, height } = CANVAS;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${name}">`,
    `<clipPath id="plate"><rect width="${width}" height="${height}" rx="18"/></clipPath>`,
    `<g clip-path="url(#plate)">`,
    `<rect width="${width}" height="${height}" fill="${COLORS.stage}"/>`,
    `<rect y="${height - READOUT}" width="${width}" height="${READOUT}" fill="${COLORS.strip}"/>`,
    `<g transform="translate(${RULER} ${RULER})">`,
    rulers(animator, home),
    selection(animator, home, name),
    guides(animator),
    `</g>`,
    readout(animator),
    `<g transform="translate(${RULER} ${RULER})">${cursor(animator, home)}</g>`,
    `</g></svg>`,
  ].join('');
}
