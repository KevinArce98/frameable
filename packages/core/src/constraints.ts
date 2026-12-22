import { aabb } from './geometry';
import type { Constraints, Frame } from './types';

function offsetInside(start: number, size: number, boundsStart: number, boundsSize: number) {
  const startOffset = boundsStart - start;
  if (startOffset > 0 || size > boundsSize) return startOffset;
  const endOffset = boundsStart + boundsSize - (start + size);
  return endOffset < 0 ? endOffset : 0;
}

export function applyBounds(frame: Frame, bounds: Frame | undefined): Frame {
  if (!bounds) return frame;
  const box = aabb(frame);
  const dx = offsetInside(box.x, box.width, bounds.x, bounds.width);
  const dy = offsetInside(box.y, box.height, bounds.y, bounds.height);
  if (dx === 0 && dy === 0) return frame;
  return { ...frame, x: frame.x + dx, y: frame.y + dy };
}

function isOutside(frame: Frame, bounds: Frame, tolerance: number): boolean {
  const box = aabb(frame);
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
