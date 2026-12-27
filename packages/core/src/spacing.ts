import { aabb } from './geometry';
import { once } from './once';
import { isSkewed } from './shear';
import { snapResize } from './snap';
import type { Axis, Frame, Guide, SnapContext, Snapper, SnapResult } from './types';

type Span = readonly [start: number, end: number];

type Box = Record<Axis, Span> & { frame?: Frame };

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

function neighborhoodOf(candidate: Box, boxes: Box[], axis: Axis) {
  const row = overlapping(boxes, candidate, CROSS_AXIS[axis]);
  const before = neighborOf(candidate, row, axis, 'before');
  const after = neighborOf(candidate, row, axis, 'after');
  const secondBefore = neighborOf(before, row, axis, 'before');
  const secondAfter = neighborOf(after, row, axis, 'after');

  const gapBefore = gapBetween(before, candidate, axis);
  const gapAfter = gapBetween(candidate, after, axis);
  const referenceBefore = gapBetween(secondBefore, before, axis);
  const referenceAfter = gapBetween(after, secondAfter, axis);

  const guidesAround = (snapped: Box, size: number): Guide[] => {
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
        frames: [previous, current].flatMap(({ frame }) => frame ?? []),
      });
    });
    return guides;
  };
  return { before, after, gapBefore, gapAfter, referenceBefore, referenceAfter, guidesAround };
}

function findSpacing(candidate: Box, boxes: Box[], axis: Axis, threshold: number) {
  const { gapBefore, gapAfter, referenceBefore, referenceAfter, guidesAround } = neighborhoodOf(
    candidate,
    boxes,
    axis
  );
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
  return { offset, guidesAround: (snapped: Box) => guidesAround(snapped, size) };
}

function edgesAtEqualGaps(candidate: Box, boxes: Box[], axis: Axis, isOppositeEdgeFixed: boolean) {
  const neighborhood = neighborhoodOf(candidate, boxes, axis);
  const { before, after, gapBefore, gapAfter, referenceBefore, referenceAfter } = neighborhood;
  const sizesBefore = [referenceBefore, ...(isOppositeEdgeFixed ? [gapAfter] : [])];
  const sizesAfter = [referenceAfter, ...(isOppositeEdgeFixed ? [gapBefore] : [])];
  const edges = [
    ...sizesBefore.map(size => ({
      size,
      side: 0 as const,
      position: before ? before[axis][1] + size : NaN,
    })),
    ...sizesAfter.map(size => ({
      size,
      side: 1 as const,
      position: after ? after[axis][0] - size : NaN,
    })),
  ].filter(({ position }) => !Number.isNaN(position));
  return { edges, guidesAround: neighborhood.guidesAround };
}

function snapResizeToSpacing(candidate: Frame, ctx: SnapContext, boxes: Box[]): SnapResult | null {
  if (!ctx.handle) return null;
  const isOppositeEdgeFixed =
    !ctx.modifiers?.alt && candidate.rotation % 90 === 0 && !isSkewed(candidate);
  const box = toBox(ctx.unsnapped ?? candidate);
  const spacing = {
    x: edgesAtEqualGaps(box, boxes, 'x', isOppositeEdgeFixed),
    y: edgesAtEqualGaps(box, boxes, 'y', isOppositeEdgeFixed),
  };
  const targetsOn = (axis: Axis) =>
    spacing[axis].edges.map(({ position, side }) => ({
      position,
      side,
      from: position,
      to: position,
    }));
  const result = snapResize(candidate, ctx.handle, ctx, { x: targetsOn('x'), y: targetsOn('y') });
  if (!result) return null;
  const snapped = toBox(result.frame);
  return {
    frame: result.frame,
    guides: result.guides.flatMap(({ axis, position }) => {
      const { edges, guidesAround } = spacing[axis];
      const edge = edges.find(other => other.position === position);
      return edge ? guidesAround(snapped, edge.size) : [];
    }),
  };
}

export function snapToSpacing(frames: readonly Frame[]): Snapper {
  const boxesOnce = once(() => frames.map((frame): Box => ({ ...toBox(frame), frame })));
  return (candidate, ctx) => {
    if ((ctx.source ?? 'pointer') !== 'pointer') return null;
    if (ctx.kind === 'resize') return snapResizeToSpacing(candidate, ctx, boxesOnce());
    if (ctx.kind !== 'move') return null;
    const boxes = boxesOnce();
    const box = toBox(candidate);
    const origin = toBox(ctx.unsnapped ?? candidate);
    const spacingX = findSpacing(origin, boxes, 'x', ctx.threshold);
    const spacingY = findSpacing(origin, boxes, 'y', ctx.threshold);
    if (!spacingX && !spacingY) return null;
    const dx = spacingX ? origin.x[0] + spacingX.offset - box.x[0] : 0;
    const dy = spacingY ? origin.y[0] + spacingY.offset - box.y[0] : 0;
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
