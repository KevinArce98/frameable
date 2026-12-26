import { aabb } from './geometry';
import type { Constraints, Frame } from './types';

export function offsetInside(
  start: number,
  size: number,
  areaStart: number,
  areaSize: number
): number {
  const toStart = areaStart - start;
  const toEnd = toStart + areaSize - size;
  return Math.max(Math.min(toStart, toEnd), Math.min(0, Math.max(toStart, toEnd)));
}

export function applyBounds(frame: Frame, bounds: Frame | undefined): Frame {
  if (!bounds) return frame;
  const box = aabb(frame);
  const area = aabb(bounds);
  const dx = offsetInside(box.x, box.width, area.x, area.width);
  const dy = offsetInside(box.y, box.height, area.y, area.height);
  if (dx === 0 && dy === 0) return frame;
  return { ...frame, x: frame.x + dx, y: frame.y + dy };
}

function isOutside(frame: Frame, area: Frame, tolerance: number): boolean {
  const box = aabb(frame);
  const bounds = aabb(area);
  return (
    box.x < bounds.x - tolerance ||
    box.y < bounds.y - tolerance ||
    box.x + box.width > bounds.x + bounds.width + tolerance ||
    box.y + box.height > bounds.y + bounds.height + tolerance
  );
}

export function satisfiesConstraints(
  frame: Frame,
  constraints: Constraints | undefined,
  lockedRatio?: number
): boolean {
  const epsilon = 1e-9;
  if (constraints) {
    if (constraints.minWidth !== undefined && frame.width < constraints.minWidth - epsilon)
      return false;
    if (constraints.minHeight !== undefined && frame.height < constraints.minHeight - epsilon)
      return false;
    if (constraints.maxWidth !== undefined && frame.width > constraints.maxWidth + epsilon)
      return false;
    if (constraints.maxHeight !== undefined && frame.height > constraints.maxHeight + epsilon)
      return false;
    if (constraints.bounds && isOutside(frame, constraints.bounds, 1e-6)) return false;
  }
  if (lockedRatio !== undefined && frame.height > 0) {
    const ratio = frame.width / frame.height;
    if (Math.abs(ratio - lockedRatio) > 1e-6 * Math.max(1, lockedRatio)) return false;
  }
  return true;
}
