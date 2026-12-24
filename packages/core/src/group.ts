import {
  aabb,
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
import { isSkewed, shearVector, unshearVector } from './shear';
import type { Frame, Point } from './types';

const DEG = Math.PI / 180;
const FLAT = 1e-9;
const ORIGIN: Point = { x: 0, y: 0 };

function unrotatedBounds(frames: readonly Frame[]): Frame {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const frame of frames) {
    const box = aabb(frame);
    minX = Math.min(minX, box.x);
    minY = Math.min(minY, box.y);
    maxX = Math.max(maxX, box.x + box.width);
    maxY = Math.max(maxY, box.y + box.height);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY, rotation: 0 };
}

export function groupBounds(frames: readonly Frame[], rotation = 0): Frame | null {
  if (frames.length === 0) return null;
  if (rotation === 0) return unrotatedBounds(frames);
  const origin = { x: 0, y: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const frame of frames) {
    for (const corner of corners(frame)) {
      const local = rotatePoint(corner, origin, -rotation);
      minX = Math.min(minX, local.x);
      minY = Math.min(minY, local.y);
      maxX = Math.max(maxX, local.x);
      maxY = Math.max(maxY, local.y);
    }
  }
  const width = maxX - minX;
  const height = maxY - minY;
  const middle = rotatePoint({ x: (minX + maxX) / 2, y: (minY + maxY) / 2 }, origin, rotation);
  return {
    x: middle.x - width / 2,
    y: middle.y - height / 2,
    width,
    height,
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

export function groupScaleIsExact(
  members: readonly Frame[],
  group: Frame,
  epsilon = 1e-6
): boolean {
  return members.every(member => {
    if (isSkewed(member)) return true;
    const quarterTurns = normalizeAngle(member.rotation - group.rotation) / 90;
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
