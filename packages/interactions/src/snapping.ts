import { applyBounds, groupBounds, runSnappers } from 'frameable-core';
import { framesEqual, overlapsAny, satisfiesConstraints } from 'frameable-core/internal';
import type {
  Axis,
  Constraints,
  Frame,
  Guide,
  Matrix,
  Operation,
  SnapContext,
  Snapper,
  SnapResult,
} from 'frameable-core';
import { SNAP_THRESHOLD } from './defaults';

const SIZE = { x: 'width', y: 'height' } as const;

function isOnStep(rotation: number, step = 0): boolean {
  const turns = rotation / step;
  return !(step > 0) || Math.abs(turns - Math.round(turns)) * step < 1e-6;
}

function withoutSnapOn(axis: Axis, snapped: SnapResult, unsnapped: Frame): SnapResult {
  const size = SIZE[axis];
  return {
    frame: { ...snapped.frame, [axis]: unsnapped[axis], [size]: unsnapped[size] },
    guides: snapped.guides.filter(guide => guide.axis !== axis),
  };
}

function respectsBounds(snapped: Frame, unsnapped: Frame, kind: Operation, bounds: Frame): boolean {
  if (kind === 'move') return framesEqual(applyBounds(snapped, bounds), snapped, 1e-6);
  const reach = groupBounds([bounds, unsnapped]);
  return reach === null || satisfiesConstraints(snapped, { bounds: reach });
}

function isUpright({ rotation, skewX = 0, skewY = 0 }: Frame): boolean {
  return rotation === 0 && skewX === 0 && skewY === 0;
}

function keepAllowedSnap(
  snapped: SnapResult,
  unsnapped: Frame,
  kind: Operation,
  constraints: Constraints | undefined,
  lockedRatio: number | undefined
): SnapResult {
  const { bounds, obstacles = [], ...sizeLimits } = constraints ?? {};
  const limits = kind === 'resize' ? sizeLimits : {};
  const candidates = [snapped];
  if (kind === 'move' || (kind === 'resize' && !lockedRatio && isUpright(unsnapped)))
    candidates.push(withoutSnapOn('x', snapped, unsnapped), withoutSnapOn('y', snapped, unsnapped));
  const isAllowed = ({ frame }: SnapResult) =>
    (kind !== 'rotate' || isOnStep(frame.rotation, sizeLimits.rotationStep)) &&
    satisfiesConstraints(frame, limits, lockedRatio) &&
    (!bounds || respectsBounds(frame, unsnapped, kind, bounds)) &&
    (!overlapsAny(frame, obstacles) || overlapsAny(unsnapped, obstacles));
  return candidates.find(isAllowed) ?? { frame: unsnapped, guides: [] };
}

function sameFrames(a: readonly Frame[] = [], b: readonly Frame[] = []): boolean {
  return (
    a.length === b.length &&
    a.every((frame, index) => {
      const other = b[index];
      return other !== undefined && framesEqual(frame, other);
    })
  );
}

export function sameGuides(a: readonly Guide[], b: readonly Guide[]): boolean {
  return (
    a.length === b.length &&
    a.every(({ axis, position, from, to, kind, frames }, index) => {
      const other = b[index];
      return (
        axis === other?.axis &&
        position === other.position &&
        from === other.from &&
        to === other.to &&
        kind === other.kind &&
        sameFrames(frames, other.frames)
      );
    })
  );
}

export function crossAxisOf(axis: Axis | undefined): Axis | undefined {
  return axis && (axis === 'x' ? 'y' : 'x');
}

export function thresholdIn({ a, b }: Matrix, screenPixels = SNAP_THRESHOLD): number {
  return screenPixels / (Math.hypot(a, b) || 1);
}

type SnapOptions = {
  snap: Snapper | readonly Snapper[] | undefined;
  constraints: Constraints | undefined;
  lockedAxis?: Axis | undefined;
  ctx: SnapContext;
};

export function snapWithin(
  frame: Frame,
  { snap, constraints, lockedAxis, ctx }: SnapOptions
): SnapResult {
  if (ctx.modifiers?.meta || ctx.modifiers?.ctrl) return { frame, guides: [] };
  const result = runSnappers(frame, snap, ctx);
  if (result.frame === frame) return result;
  const snapped = lockedAxis ? withoutSnapOn(lockedAxis, result, frame) : result;
  return keepAllowedSnap(snapped, frame, ctx.kind, constraints, ctx.aspectRatio);
}
