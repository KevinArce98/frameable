import {
  HANDLE_DIRECTION,
  aabb,
  handlePosition,
  normalizeAngle,
  resizeAround,
  rotateVector,
} from './geometry';
import { once } from './once';
import { isSkewed, shearVector } from './shear';
import type { Axis, Frame, Guide, Handle, Point, SnapContext, Snapper, SnapResult } from './types';

export function runSnappers(
  frame: Frame,
  snappers: Snapper | readonly Snapper[] | undefined,
  ctx: SnapContext
): SnapResult {
  if (!snappers) return { frame, guides: [] };
  const list = typeof snappers === 'function' ? [snappers] : snappers;
  let current = frame;
  let guides: Guide[] = [];
  for (const snapper of list) {
    const result = snapper(current, { ...ctx, unsnapped: frame });
    if (!result) continue;
    const before = aabb(current);
    const after = aabb(result.frame);
    const stillAligned = ({ axis }: Guide) =>
      Math.abs(sidePosition(after, axis, 0) - sidePosition(before, axis, 0)) < 1e-6 &&
      Math.abs(sidePosition(after, axis, 1) - sidePosition(before, axis, 1)) < 1e-6;
    guides = [...guides.filter(stillAligned), ...result.guides];
    current = result.frame;
  }
  return { frame: current, guides };
}

function isStep(size: number): boolean {
  return size > 0 && size < Infinity;
}

function roundTo(value: number, size: number): number {
  return isStep(size) ? Math.round(value / size) * size : value;
}

function roundSizeTo(value: number, size: number): number {
  return isStep(size) ? Math.max(size, roundTo(value, size)) : value;
}

export function anchorFor(handle: Handle, ctx: SnapContext): readonly [number, number] {
  const [hx, hy] = HANDLE_DIRECTION[handle];
  return ctx.modifiers?.alt ? [0, 0] : [-hx, -hy];
}

export function lockedRatio({ aspectRatio = 0 }: SnapContext): number | null {
  return aspectRatio > 0 && aspectRatio < Infinity ? aspectRatio : null;
}

export type SnapToGridOptions = { origin?: Point | undefined };

type Grid = Record<Axis, { step: number; origin: number }>;

function lineClosestTo(position: number, { step, origin }: Grid[Axis]): number {
  return roundTo(position - origin, step) + origin;
}

function lineForSide(side: number, fixed: number, end: SideEnd, grid: Grid[Axis]): number {
  const line = lineClosestTo(side, grid);
  const outwards = end === 1 ? 1 : -1;
  if ((line - fixed) * outwards > 1e-9) return line;
  const steps = Math.floor((outwards * (fixed - grid.origin)) / grid.step + 1e-9) + 1;
  return grid.origin + outwards * steps * grid.step;
}

function resizeToGridLines(candidate: Frame, handle: Handle, ctx: SnapContext, grid: Grid) {
  const origin = ctx.unsnapped ?? candidate;
  const box = aabb(origin);
  const dragged = handlePosition(origin, handle);
  const linesOn = (axis: Axis): Target[] => {
    const middle = sidePosition(box, axis, 0.5);
    if (!isStep(grid[axis].step) || Math.abs(dragged[axis] - middle) < 1e-9) return [];
    const end = dragged[axis] > middle ? 1 : 0;
    const fixed = ctx.modifiers?.alt ? middle : sidePosition(box, axis, 1 - end);
    const position = lineForSide(dragged[axis], fixed, end, grid[axis]);
    return [{ position, from: position, to: position, side: end }];
  };
  const anyDistance = { ...ctx, threshold: Infinity };
  return snapResize(candidate, handle, anyDistance, { x: linesOn('x'), y: linesOn('y') });
}

function roundSizes(candidate: Frame, ctx: SnapContext, grid: Grid): Frame {
  const [hx, hy] = ctx.handle ? HANDLE_DIRECTION[ctx.handle] : [1, 1];
  const ratio = lockedRatio(ctx);
  let width = hx === 0 ? candidate.width : roundSizeTo(candidate.width, grid.x.step);
  let height = hy === 0 ? candidate.height : roundSizeTo(candidate.height, grid.y.step);
  if (ratio && hx === 0) width = height * ratio;
  else if (ratio) height = width / ratio;
  if (!ctx.handle) return { ...candidate, width, height };
  return resizeAround(candidate, anchorFor(ctx.handle, ctx), width, height);
}

export function snapToGrid(
  size: number | Point,
  { origin = { x: 0, y: 0 } }: SnapToGridOptions = {}
): Snapper {
  const steps = typeof size === 'number' ? { x: size, y: size } : size;
  const grid: Grid = {
    x: { step: steps.x, origin: origin.x },
    y: { step: steps.y, origin: origin.y },
  };
  return (candidate, ctx) => {
    if (ctx.kind === 'move') {
      const box = aabb(candidate);
      const x = candidate.x + lineClosestTo(box.x, grid.x) - box.x;
      const y = candidate.y + lineClosestTo(box.y, grid.y) - box.y;
      return { frame: { ...candidate, x, y }, guides: [] };
    }
    if (ctx.kind !== 'resize') return null;
    if (!ctx.handle || isTurnedOffAxis(candidate))
      return { frame: roundSizes(candidate, ctx, grid), guides: [] };
    const result = resizeToGridLines(candidate, ctx.handle, ctx, grid);
    return { frame: result?.frame ?? candidate, guides: [] };
  };
}

function isTurnedOffAxis(frame: Frame): boolean {
  return frame.rotation % 90 !== 0 || isSkewed(frame);
}

export type SnapToFramesOptions = { edges?: boolean | undefined; centers?: boolean | undefined };

type SideEnd = 0 | 1;

export type Target = {
  position: number;
  from: number;
  to: number;
  side?: SideEnd;
  frame?: Frame;
};

export type Targets = Record<Axis, Target[]>;

type Alignment = { offset: number; target: Target };

function collectTargets(frames: readonly Frame[], options: SnapToFramesOptions): Targets {
  const { edges = true, centers = true } = options;
  const x: Target[] = [];
  const y: Target[] = [];
  for (const frame of frames) {
    const box = aabb(frame);
    const xs = [];
    const ys = [];
    if (edges) {
      xs.push(box.x, box.x + box.width);
      ys.push(box.y, box.y + box.height);
    }
    if (centers) {
      xs.push(box.x + box.width / 2);
      ys.push(box.y + box.height / 2);
    }
    for (const position of xs) x.push({ position, from: box.y, to: box.y + box.height, frame });
    for (const position of ys) y.push({ position, from: box.x, to: box.x + box.width, frame });
  }
  return { x, y };
}

function nearest(sources: number[], targets: Target[], threshold: number): Alignment | null {
  let best: Alignment | null = null;
  for (const source of sources) {
    for (const target of targets) {
      const offset = target.position - source;
      if (!(Math.abs(offset) <= threshold)) continue;
      if (!best || Math.abs(offset) < Math.abs(best.offset)) best = { offset, target };
    }
  }
  return best;
}

function guideFor(
  axis: Axis,
  target: Target,
  candidates: Target[],
  spanFrom: number,
  spanTo: number
): Guide {
  let from = Math.min(target.from, spanFrom);
  let to = Math.max(target.to, spanTo);
  const frames = new Set<Frame>();
  for (const other of candidates) {
    if (Math.abs(other.position - target.position) > 1e-9) continue;
    from = Math.min(from, other.from);
    to = Math.max(to, other.to);
    if (other.frame) frames.add(other.frame);
  }
  return { axis, position: target.position, from, to, frames: [...frames] };
}

function guidesFor(
  box: Frame,
  snapX: Alignment | null,
  snapY: Alignment | null,
  targets: Targets
): Guide[] {
  const guides: Guide[] = [];
  if (snapX) guides.push(guideFor('x', snapX.target, targets.x, box.y, box.y + box.height));
  if (snapY) guides.push(guideFor('y', snapY.target, targets.y, box.x, box.x + box.width));
  return guides;
}

type SizeChange = { width: number; height: number };

type MovingSide = { end: SideEnd; travel: SizeChange };

type SidePull = {
  offset: number;
  travel: SizeChange;
  direction: SizeChange;
  change: SizeChange;
  reach: number;
};

function sidePosition(box: Frame, axis: Axis, end: number): number {
  return axis === 'x' ? box.x + end * box.width : box.y + end * box.height;
}

function targetsOfSide(targets: Target[], end: SideEnd): Target[] {
  return targets.filter(({ side }) => side === undefined || side === end);
}

function changeOfBoth(x: SidePull, y: SidePull): SizeChange {
  const determinant = x.travel.width * y.travel.height - x.travel.height * y.travel.width;
  return {
    width: (x.offset * y.travel.height - y.offset * x.travel.height) / determinant,
    height: (y.offset * x.travel.width - x.offset * y.travel.width) / determinant,
  };
}

function changeOf(
  x: SidePull | null,
  y: SidePull | null,
  canCombine: (change: SizeChange) => boolean
): SizeChange | null {
  if (!x || !y) return (x ?? y)?.change ?? null;
  const combined = changeOfBoth(x, y);
  if (canCombine(combined)) return combined;
  return y.reach < x.reach ? y.change : x.change;
}

export function snapResize(
  candidate: Frame,
  handle: Handle,
  ctx: SnapContext,
  targets: Targets
): SnapResult | null {
  const [hx, hy] = HANDLE_DIRECTION[handle];
  const anchor = anchorFor(handle, ctx);
  const ratio = lockedRatio(ctx);
  const isFreeCorner = hx !== 0 && hy !== 0 && !ratio;
  const lockedDirection = ratio ? { width: ratio, height: 1 } : { width: hx, height: hy };
  const origin = ctx.unsnapped ?? candidate;
  const isTilted = isTurnedOffAxis(candidate);
  const maxReach = ctx.threshold * (ctx.modifiers?.alt ? 2 : 1);
  const maxChange = 2 * maxReach;
  const maxWidthChange = hx !== 0 || isTilted ? maxChange : Infinity;
  const maxHeightChange = hy !== 0 || isTilted ? maxChange : Infinity;
  const isSmall = (change: SizeChange) =>
    Math.abs(change.width) <= maxWidthChange && Math.abs(change.height) <= maxHeightChange;
  const reachOf = (change: SizeChange) =>
    Math.max(Math.abs(hx * change.width), Math.abs(hy * change.height));

  const box = aabb(origin);
  const directionOf = (local: Point) =>
    rotateVector(shearVector(candidate, local), candidate.rotation);
  const widthDirection = directionOf({ x: 1, y: 0 });
  const heightDirection = directionOf({ x: 0, y: 1 });

  const movingSides = (axis: Axis): MovingSide[] =>
    ([0, 1] as const)
      .map(end => {
        const travelPer = (direction: number, anchorSide: number) =>
          ((end * 2 - 1) * Math.abs(direction) - anchorSide * direction) / 2;
        const travel = {
          width: travelPer(widthDirection[axis], anchor[0]),
          height: travelPer(heightDirection[axis], anchor[1]),
        };
        return { end, travel };
      })
      .filter(({ travel }) => Math.abs(hx * travel.width) + Math.abs(hy * travel.height) > 1e-9);

  const nearestPull = (axis: Axis, sides: MovingSide[]): SidePull | null => {
    let best: SidePull | null = null;
    for (const { end, travel } of sides) {
      const candidates = targetsOfSide(targets[axis], end);
      const snap = nearest([sidePosition(box, axis, end)], candidates, ctx.threshold);
      if (!snap) continue;
      const direction = isFreeCorner ? travel : lockedDirection;
      const { width, height } = direction;
      const scale = snap.offset / (travel.width * width + travel.height * height);
      const change = { width: width * scale, height: height * scale };
      const reach = reachOf(change);
      if (reach <= maxReach + 1e-9 && (!best || reach < best.reach))
        best = { offset: snap.offset, travel, direction, change, reach };
    }
    return best;
  };

  const sidesX = movingSides('x');
  const sidesY = movingSides('y');
  const pullX = nearestPull('x', sidesX);
  const pullY = nearestPull('y', sidesY);
  const change = changeOf(pullX, pullY, combined => isFreeCorner && isSmall(combined));
  if (!change) return null;

  const isPulled = (side: 'width' | 'height') =>
    [pullX, pullY].some(pull => pull && Math.abs(pull.direction[side]) > 1e-9);
  const width = isPulled('width') ? origin.width + change.width : candidate.width;
  const height = isPulled('height') ? origin.height + change.height : candidate.height;
  if (!(width > 0 && height > 0)) return null;
  const frame = resizeAround(candidate, anchor, width, height);
  const snappedBox = aabb(frame);
  const aligned = (axis: Axis, sides: MovingSide[]) =>
    sides
      .map(({ end }) =>
        nearest([sidePosition(snappedBox, axis, end)], targetsOfSide(targets[axis], end), 1e-6)
      )
      .find(alignment => alignment !== null) ?? null;
  return {
    frame,
    guides: guidesFor(snappedBox, aligned('x', sidesX), aligned('y', sidesY), targets),
  };
}

function snapToTargets(createTargets: () => Targets): Snapper {
  const targetsOnce = once(createTargets);
  return (candidate, ctx) => {
    if (ctx.source === 'keyboard') return null;
    if (ctx.kind === 'resize' && ctx.handle)
      return snapResize(candidate, ctx.handle, ctx, targetsOnce());
    if (ctx.kind !== 'move') return null;
    const targets = targetsOnce();
    const origin = aabb(ctx.unsnapped ?? candidate);
    const linesOf = (axis: Axis) => [0, 0.5, 1].map(end => sidePosition(origin, axis, end));
    const snapX = nearest(linesOf('x'), targets.x, ctx.threshold);
    const snapY = nearest(linesOf('y'), targets.y, ctx.threshold);
    if (!snapX && !snapY) return null;
    const box = aabb(candidate);
    const dx = snapX ? origin.x + snapX.offset - box.x : 0;
    const dy = snapY ? origin.y + snapY.offset - box.y : 0;
    const movedBox = { ...box, x: box.x + dx, y: box.y + dy };
    return {
      frame: { ...candidate, x: candidate.x + dx, y: candidate.y + dy },
      guides: guidesFor(movedBox, snapX, snapY, targets),
    };
  };
}

export function snapToFrames(frames: readonly Frame[], options: SnapToFramesOptions = {}): Snapper {
  return snapToTargets(() => collectTargets(frames, options));
}

export type SnapLine = Pick<Guide, 'axis' | 'position'>;

export function snapToLines(lines: readonly SnapLine[]): Snapper {
  const targetsOn = (axis: Axis) =>
    lines
      .filter(line => line.axis === axis)
      .map(({ position }) => ({ position, from: position, to: position }));
  const snap = snapToTargets(() => ({ x: targetsOn('x'), y: targetsOn('y') }));
  return (candidate, ctx) => {
    const result = snap(candidate, ctx);
    return (
      result && {
        ...result,
        guides: result.guides.map(({ axis, position }) => ({ axis, position })),
      }
    );
  };
}

export type SnapToRotationOptions = { threshold?: number | undefined };

export function snapToRotation(
  references: readonly (Frame | number)[],
  { threshold = 3 }: SnapToRotationOptions = {}
): Snapper {
  const anglesOnce = once(() =>
    references.map(reference => (typeof reference === 'number' ? reference : reference.rotation))
  );
  return (candidate, ctx) => {
    if (ctx.kind !== 'rotate' || ctx.source === 'keyboard' || ctx.modifiers?.shift) return null;
    const { rotation: unsnapped } = ctx.unsnapped ?? candidate;
    let nearestTurn = Infinity;
    for (const angle of anglesOnce()) {
      const turn = angle - unsnapped;
      const toParallel = turn - Math.round(turn / 90) * 90;
      if (Math.abs(toParallel) < Math.abs(nearestTurn)) nearestTurn = toParallel;
    }
    if (nearestTurn === Infinity || Math.abs(nearestTurn) > threshold) return null;
    const rotation = normalizeAngle(unsnapped + nearestTurn);
    return { frame: { ...candidate, rotation }, guides: [] };
  };
}

export type SnapToBoundsOptions = { edges?: boolean | undefined; centers?: boolean | undefined };

export function snapToBounds(bounds: Frame, options: SnapToBoundsOptions = {}): Snapper {
  const snap = snapToFrames([bounds], options);
  const spans = {
    x: { from: bounds.y, to: bounds.y + bounds.height },
    y: { from: bounds.x, to: bounds.x + bounds.width },
  };
  return (candidate, ctx) => {
    const result = snap(candidate, ctx);
    return (
      result && {
        ...result,
        guides: result.guides.map(guide => ({ ...guide, ...spans[guide.axis] })),
      }
    );
  };
}
