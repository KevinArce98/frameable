import { aabb } from './geometry';
import { groupBounds } from './group';
import type { Frame } from './types';

export type Alignment = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

type Axis = 'x' | 'y';

const ALIGNMENTS: Record<Alignment, readonly [axis: Axis, fraction: number]> = {
  left: ['x', 0],
  center: ['x', 0.5],
  right: ['x', 1],
  top: ['y', 0],
  middle: ['y', 0.5],
  bottom: ['y', 1],
};

const SIZE = { x: 'width', y: 'height' } as const;

function shift(frame: Frame, axis: Axis, offset: number): Frame {
  return Math.abs(offset) < 1e-9 ? frame : { ...frame, [axis]: frame[axis] + offset };
}

export function alignFrames(
  frames: readonly Frame[],
  alignment: Alignment,
  reference?: Frame
): Frame[] {
  const target = reference ? aabb(reference) : groupBounds(frames);
  if (!target) return [];
  const [axis, fraction] = ALIGNMENTS[alignment];
  const size = SIZE[axis];
  return frames.map(frame => {
    const box = aabb(frame);
    return shift(frame, axis, target[axis] - box[axis] + (target[size] - box[size]) * fraction);
  });
}

export function distributeFrames(frames: readonly Frame[], axis: Axis, gap?: number): Frame[] {
  const result = [...frames];
  const ordered = frames
    .map((frame, index) => {
      const box = aabb(frame);
      const length = box[SIZE[axis]];
      return { frame, index, start: box[axis], length, end: box[axis] + length };
    })
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const first = ordered[0];
  const last = ordered.at(-1);
  if (!first || !last || (gap === undefined && ordered.length < 3)) return result;
  const occupied = ordered.reduce((total, { length }) => total + length, 0);
  const space = gap ?? (last.end - first.start - occupied) / (ordered.length - 1);
  let position = first.start;
  for (const { frame, index, start, length } of ordered) {
    result[index] = shift(frame, axis, position - start);
    position += length + space;
  }
  return result;
}
