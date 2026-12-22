import { aabb } from './geometry';
import type { Frame, Guide, Snapper } from './types';

type Axis = 'x' | 'y';

type Span = readonly [start: number, end: number];

type Box = Record<Axis, Span>;

type Side = 'before' | 'after';

type Spacing = { offset: number; size: number };

const CROSS_AXIS = { x: 'y', y: 'x' } as const;
const EPSILON = 1e-6;

function toBox(frame: Frame): Box {
  const { x, y, width, height } = aabb(frame);
  return { x: [x, x + width], y: [y, y + height] };
}

function shift([start, end]: Span, offset: number): Span {
  return [start + offset, end + offset];
}

function overlap(a: Span, b: Span): Span {
  return [Math.max(a[0], b[0]), Math.min(a[1], b[1])];
}

function overlapping(boxes: Box[], origin: Box, axis: Axis): Box[] {
  return boxes.filter(box => {
    const [start, end] = overlap(box[axis], origin[axis]);
    return end > start;
  });
}

function gapBetween(before: Box | undefined, after: Box | undefined, axis: Axis): number {
  return before && after ? after[axis][0] - before[axis][1] : NaN;
}

function neighborOf(origin: Box | undefined, boxes: Box[], axis: Axis, side: Side) {
  let neighbor: Box | undefined;
  let nearestGap = Infinity;
  if (!origin) return neighbor;
  for (const box of overlapping(boxes, origin, CROSS_AXIS[axis])) {
    const gap = side === 'before' ? gapBetween(box, origin, axis) : gapBetween(origin, box, axis);
    if (box === origin || gap < -EPSILON || gap >= nearestGap) continue;
    neighbor = box;
    nearestGap = gap;
  }
  return neighbor;
}

function findSpacing(candidate: Box, boxes: Box[], axis: Axis, threshold: number) {
  const row = overlapping(boxes, candidate, CROSS_AXIS[axis]);
  const before = neighborOf(candidate, row, axis, 'before');
  const after = neighborOf(candidate, row, axis, 'after');
  const secondBefore = neighborOf(before, row, axis, 'before');
  const secondAfter = neighborOf(after, row, axis, 'after');

  const gapBefore = gapBetween(before, candidate, axis);
  const gapAfter = gapBetween(candidate, after, axis);
  const referenceBefore = gapBetween(secondBefore, before, axis);
  const referenceAfter = gapBetween(after, secondAfter, axis);
  const spacings: Spacing[] = [
    { offset: (gapAfter - gapBefore) / 2, size: (gapAfter + gapBefore) / 2 },
    { offset: referenceBefore - gapBefore, size: referenceBefore },
    { offset: gapAfter - referenceAfter, size: referenceAfter },
  ];

  let nearest: Spacing | undefined;
  for (const spacing of spacings) {
    const distance = Math.abs(spacing.offset);
    if (distance <= threshold && (!nearest || distance < Math.abs(nearest.offset)))
      nearest = spacing;
  }
  if (!nearest) return null;
  const { offset, size } = nearest;

  const guidesAround = (snapped: Box): Guide[] => {
    const guides: Guide[] = [];
    const sequence = [secondBefore, before, snapped, after, secondAfter];
    sequence.forEach((current, index) => {
      const previous = sequence[index - 1];
      if (!previous || !current) return;
      if (!(Math.abs(gapBetween(previous, current, axis) - size) <= EPSILON)) return;
      const cross = CROSS_AXIS[axis];
      const [start, end] = overlap(previous[cross], current[cross]);
      guides.push({
        axis,
        position: (start + end) / 2,
        from: previous[axis][1],
        to: current[axis][0],
        kind: 'gap',
      });
    });
    return guides;
  };
  return { offset, guidesAround };
}

export function snapToSpacing(frames: readonly Frame[]): Snapper {
  const boxes = frames.map(toBox);
  return (candidate, ctx) => {
    if (ctx.kind !== 'move' || (ctx.source ?? 'pointer') !== 'pointer') return null;
    const box = toBox(candidate);
    const spacingX = findSpacing(box, boxes, 'x', ctx.threshold);
    const spacingY = findSpacing(box, boxes, 'y', ctx.threshold);
    if (!spacingX && !spacingY) return null;
    const dx = spacingX?.offset ?? 0;
    const dy = spacingY?.offset ?? 0;
    const snapped = { x: shift(box.x, dx), y: shift(box.y, dy) };
    return {
      frame: { ...candidate, x: candidate.x + dx, y: candidate.y + dy },
      guides: [
        ...(spacingX?.guidesAround(snapped) ?? []),
        ...(spacingY?.guidesAround(snapped) ?? []),
      ],
    };
  };
}
