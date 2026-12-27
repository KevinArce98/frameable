import {
  aabb,
  boundsOfPoints,
  center,
  corners,
  flipped,
  framesEqual,
  isMirrored,
  localToSurface,
  normalizeAngle,
  rotatePoint,
  surfaceToLocal,
} from './geometry';
import type { Size } from './fit';
import { DEG } from './numeric';
import { isSkewed, shearVector, unshearVector } from './shear';
import type { Axis, Constraints, Frame, Point } from './types';

const FLAT = 1e-9;
const ORIGIN: Point = { x: 0, y: 0 };

export type SizeLimits = Pick<Constraints, 'minWidth' | 'minHeight' | 'maxWidth' | 'maxHeight'>;

function extremesOf(frame: Frame): Point[] {
  const { x, y, width, height } = aabb(frame);
  return [
    { x, y },
    { x: x + width, y: y + height },
  ];
}

export function groupBounds(frames: readonly Frame[], rotation = 0): Frame | null {
  if (frames.length === 0) return null;
  if (rotation === 0) return boundsOfPoints(frames.flatMap(extremesOf));
  const upright = boundsOfPoints(
    frames.flatMap(frame => corners(frame).map(corner => rotatePoint(corner, ORIGIN, -rotation)))
  );
  const middle = rotatePoint(center(upright), ORIGIN, rotation);
  return {
    ...upright,
    x: middle.x - upright.width / 2,
    y: middle.y - upright.height / 2,
    rotation: normalizeAngle(rotation),
  };
}

type Shape = Omit<Frame, 'x' | 'y'>;

function shapeFrom(axisX: Point, axisY: Point, rotation: number): Shape | null {
  const x = rotatePoint(axisX, ORIGIN, -rotation);
  const y = rotatePoint(axisY, ORIGIN, -rotation);
  const area = x.x * y.y - x.y * y.x;
  if (!(x.x > FLAT && y.y > FLAT && area > FLAT)) return null;
  return {
    width: x.x,
    height: y.y,
    rotation,
    skewX: Math.atan(y.x / y.y) / DEG,
    skewY: Math.atan(x.y / x.x) / DEG,
  };
}

function exactShape(member: Frame, from: Frame, to: Frame, scale: Point, mirror: Point): Shape {
  const relative = member.rotation - from.rotation;
  const mirrored = relative * mirror.x * mirror.y;
  const axisOf = (local: Point) => {
    const surface = rotatePoint(shearVector(member, local), ORIGIN, relative);
    const { x, y } = unshearVector(from, surface);
    return shearVector(to, { x: x * scale.x * mirror.x, y: y * scale.y * mirror.y });
  };
  const axisX = axisOf({ x: mirror.x, y: 0 });
  const axisY = axisOf({ x: 0, y: mirror.y });
  const alongX = Math.atan2(axisX.y, axisX.x) / DEG;
  const shape = shapeFrom(axisX, axisY, mirrored) ??
    shapeFrom(axisX, axisY, alongX) ?? { width: 0, height: 0, rotation: mirrored };
  return {
    ...shape,
    width: member.width * shape.width,
    height: member.height * shape.height,
    rotation: normalizeAngle(to.rotation + shape.rotation),
  };
}

export function applyToGroup(members: readonly Frame[], from: Frame, to: Frame): Frame[] {
  if (framesEqual(from, to)) return [...members];
  const scaleX = from.width === 0 ? 1 : to.width / from.width;
  const scaleY = from.height === 0 ? 1 : to.height / from.height;
  const acrossX = isMirrored(from, to, 'x');
  const acrossY = isMirrored(from, to, 'y');
  const mirror = { x: acrossX ? -1 : 1, y: acrossY ? -1 : 1 };
  return members.map(member => {
    const local = surfaceToLocal(from, center(member));
    const nextCenter = localToSurface(to, {
      x: local.x * scaleX * mirror.x,
      y: local.y * scaleY * mirror.y,
    });
    if (isSkewed(member) || isSkewed(from) || isSkewed(to)) {
      const shape = exactShape(member, from, to, { x: scaleX, y: scaleY }, mirror);
      return {
        ...flipped(member, acrossX, acrossY),
        ...shape,
        x: nextCenter.x - shape.width / 2,
        y: nextCenter.y - shape.height / 2,
      };
    }
    const relative = (member.rotation - from.rotation) * DEG * mirror.x * mirror.y;
    const cos = Math.cos(relative);
    const sin = Math.sin(relative);
    const axisX = { x: scaleX * member.width * cos, y: scaleY * member.width * sin };
    const axisY = { x: -scaleX * member.height * sin, y: scaleY * member.height * cos };
    const width = Math.hypot(axisX.x, axisX.y);
    let height = Math.hypot(axisY.x, axisY.y);
    let angle = relative;
    if (width > FLAT) {
      height = Math.abs(axisX.x * axisY.y - axisX.y * axisY.x) / width;
      angle = Math.atan2(axisX.y, axisX.x);
    } else if (height > FLAT) angle = Math.atan2(-axisY.x, axisY.y);
    return {
      ...flipped(member, acrossX, acrossY),
      x: nextCenter.x - width / 2,
      y: nextCenter.y - height / 2,
      width,
      height,
      rotation: normalizeAngle(to.rotation + angle / DEG),
    };
  });
}

type Scales = Record<Axis, number>;

function scaleTo(limit: number, size: number): number {
  return size === 0 ? 1 : limit / size;
}

function quarterTurnsBetween(member: Frame, group: Frame): number {
  return normalizeAngle(member.rotation - group.rotation) / 90;
}

function alongGroup(
  member: Frame,
  group: Frame,
  { width, height }: Size,
  strictest: (...scales: number[]) => number
): Scales {
  const turns = quarterTurnsBetween(member, group);
  const nearest = Math.round(turns);
  if (isSkewed(member) || Math.abs(turns - nearest) > FLAT) {
    const both = strictest(width, height);
    return { x: both, y: both };
  }
  return nearest % 2 === 0 ? { x: width, y: height } : { x: height, y: width };
}

export function groupSizeLimits(
  members: readonly Frame[],
  group: Frame,
  { minWidth = 0, minHeight = 0, maxWidth = Infinity, maxHeight = Infinity }: SizeLimits
): Record<keyof SizeLimits, number> {
  const least: Scales = { x: 0, y: 0 };
  const most: Scales = { x: Infinity, y: Infinity };
  for (const member of members) {
    const { width, height } = member;
    const toMin = { width: scaleTo(minWidth, width), height: scaleTo(minHeight, height) };
    const toMax = { width: scaleTo(maxWidth, width), height: scaleTo(maxHeight, height) };
    const low = alongGroup(member, group, toMin, Math.max);
    const high = alongGroup(member, group, toMax, Math.min);
    for (const axis of ['x', 'y'] as const) {
      least[axis] = Math.max(least[axis], Math.min(low[axis], 1));
      most[axis] = Math.min(most[axis], Math.max(high[axis], 1));
    }
  }
  return {
    minWidth: group.width * least.x,
    minHeight: group.height * least.y,
    maxWidth: group.width === 0 ? Infinity : group.width * most.x,
    maxHeight: group.height === 0 ? Infinity : group.height * most.y,
  };
}

export function groupScaleIsExact(
  members: readonly Frame[],
  group: Frame,
  epsilon = 1e-6
): boolean {
  return members.every(member => {
    if (isSkewed(member)) return true;
    const quarterTurns = quarterTurnsBetween(member, group);
    return Math.abs(quarterTurns - Math.round(quarterTurns)) * 90 < epsilon;
  });
}

export function sharedRotation(frames: readonly Frame[], epsilon = 1e-6): number {
  const first = frames[0];
  if (!first) return 0;
  const shared = frames.every(
    frame => Math.abs(normalizeAngle(frame.rotation - first.rotation)) < epsilon
  );
  return shared ? first.rotation : 0;
}
