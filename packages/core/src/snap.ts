import { HANDLE_DIRECTION, aabb, normalizeAngle, resizeAround, rotateVector } from './geometry';
import { once } from './once';
import { isSkewed, shearVector } from './shear';
import type { Axis, Frame, Guide, Handle, Point, SnapContext, Snapper, SnapResult } from './types';

export function runSnappers(
  frame: Frame,
  snappers: Snapper | Snapper[] | undefined,
  ctx: SnapContext
): SnapResult {
  if (!snappers) return { frame, guides: [] };
  const list = Array.isArray(snappers) ? snappers : [snappers];
  let current = frame;
  let guides: Guide[] = [];
  for (const snapper of list) {
    const result = snapper(current, ctx);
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

export function snapToGrid(size: number | Point): Snapper {
  const grid = typeof size === 'number' ? { x: size, y: size } : size;
  return (candidate, ctx) => {
    if (ctx.kind === 'move') {
      return {
        frame: { ...candidate, x: roundTo(candidate.x, grid.x), y: roundTo(candidate.y, grid.y) },
        guides: [],
      };
    }
    if (ctx.kind === 'resize') {
      const [hx, hy] = ctx.handle ? HANDLE_DIRECTION[ctx.handle] : [1, 1];
      const ratio = lockedRatio(ctx);
      let width = hx === 0 ? candidate.width : roundSizeTo(candidate.width, grid.x);
      let height = hy === 0 ? candidate.height : roundSizeTo(candidate.height, grid.y);
      if (ratio && hx === 0) width = height * ratio;
      else if (ratio) height = width / ratio;
      return {
        frame: ctx.handle
          ? resizeAround(candidate, anchorFor(ctx.handle, ctx), width, height)
          : { ...candidate, width, height },
        guides: [],
      };
    }
    return null;
  };
}

export type SnapToFramesOptions = { edges?: boolean; centers?: boolean };

type SideEnd = 0 | 1;

export type Target = { position: number; from: number; to: number; side?: SideEnd };

export type Targets = Record<Axis, Target[]>;

type Alignment = { offset: number; target: Target };

function collectTargets(frames: Frame[], options: SnapToFramesOptions): Targets {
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
    for (const position of xs) x.push({ position, from: box.y, to: box.y + box.height });
    for (const position of ys) y.push({ position, from: box.x, to: box.x + box.width });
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
  for (const other of candidates) {
    if (Math.abs(other.position - target.position) > 1e-9) continue;
    from = Math.min(from, other.from);
    to = Math.max(to, other.to);
  }
  return { axis, position: target.position, from, to };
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

type SidePull = { offset: number; travel: SizeChange; change: SizeChange; reach: number };

function sidePosition(box: Frame, axis: Axis, end: SideEnd): number {
  return axis === 'x' ? box.x + end * box.width : box.y + end * box.height;
}

function targetsOfSide(targets: Target[], end: SideEnd): Target[] {
  return targets.filter(({ side }) => side === undefined || side === end);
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
  const isTilted = candidate.rotation % 90 !== 0 || isSkewed(candidate);
  const maxReach = ctx.threshold * (ctx.modifiers?.alt ? 2 : 1);
  const maxChange = 2 * maxReach;
  const maxWidthChange = hx !== 0 || isTilted ? maxChange : Infinity;
  const maxHeightChange = hy !== 0 || isTilted ? maxChange : Infinity;
  const isSmall = (change: SizeChange) =>
    Math.abs(change.width) <= maxWidthChange && Math.abs(change.height) <= maxHeightChange;
  const reachOf = (change: SizeChange) =>
    Math.max(Math.abs(hx * change.width), Math.abs(hy * change.height));

  const box = aabb(candidate);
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
      const { width, height } = isFreeCorner ? travel : lockedDirection;
      const scale = snap.offset / (travel.width * width + travel.height * height);
      const change = { width: width * scale, height: height * scale };
      const reach = reachOf(change);
      if (reach <= maxReach + 1e-9 && (!best || reach < best.reach))
        best = { offset: snap.offset, travel, change, reach };
    }
    return best;
  };

  const sidesX = movingSides('x');
  const sidesY = movingSides('y');
  const pullX = nearestPull('x', sidesX);
  const pullY = nearestPull('y', sidesY);
  let change = pullX?.change ?? pullY?.change;
  if (!change) return null;
  if (pullX && pullY) {
    if (pullY.reach < pullX.reach) change = pullY.change;
    if (isFreeCorner) {
      const determinant =
        pullX.travel.width * pullY.travel.height - pullX.travel.height * pullY.travel.width;
      const combined = {
        width:
          (pullX.offset * pullY.travel.height - pullY.offset * pullX.travel.height) / determinant,
        height:
          (pullY.offset * pullX.travel.width - pullX.offset * pullY.travel.width) / determinant,
      };
      if (isSmall(combined)) change = combined;
    }
  }

  const width = candidate.width + change.width;
  const height = candidate.height + change.height;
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
    const box = aabb(candidate);
    const snapX = nearest(
      [box.x, box.x + box.width / 2, box.x + box.width],
      targets.x,
      ctx.threshold
    );
    const snapY = nearest(
      [box.y, box.y + box.height / 2, box.y + box.height],
      targets.y,
      ctx.threshold
    );
    if (!snapX && !snapY) return null;
    const dx = snapX?.offset ?? 0;
    const dy = snapY?.offset ?? 0;
    const movedBox = { ...box, x: box.x + dx, y: box.y + dy };
    return {
      frame: { ...candidate, x: candidate.x + dx, y: candidate.y + dy },
      guides: guidesFor(movedBox, snapX, snapY, targets),
    };
  };
}

export function snapToFrames(frames: Frame[], options: SnapToFramesOptions = {}): Snapper {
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

export type SnapToRotationOptions = { threshold?: number };

export function snapToRotation(
  references: readonly (Frame | number)[],
  { threshold = 3 }: SnapToRotationOptions = {}
): Snapper {
  const anglesOnce = once(() =>
    references.map(reference => (typeof reference === 'number' ? reference : reference.rotation))
  );
  return (candidate, ctx) => {
    if (ctx.kind !== 'rotate' || ctx.source === 'keyboard' || ctx.modifiers?.shift) return null;
    let nearestTurn = Infinity;
    for (const angle of anglesOnce()) {
      const turn = angle - candidate.rotation;
      const toParallel = turn - Math.round(turn / 90) * 90;
      if (Math.abs(toParallel) < Math.abs(nearestTurn)) nearestTurn = toParallel;
    }
    if (nearestTurn === Infinity || Math.abs(nearestTurn) > threshold) return null;
    const rotation = normalizeAngle(candidate.rotation + nearestTurn);
    return { frame: { ...candidate, rotation }, guides: [] };
  };
}

export type SnapToBoundsOptions = { edges?: boolean; centers?: boolean };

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
