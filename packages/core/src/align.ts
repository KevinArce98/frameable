import { aabb } from './geometry';
import { groupBounds } from './group';
import type { Axis, Frame } from './types';

export type Alignment = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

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
  const boxes = frames
    .map((frame, index) => {
      const box = aabb(frame);
      const length = box[SIZE[axis]];
      return { frame, index, start: box[axis], length, end: box[axis] + length };
    })
    .sort((a, b) => a.start + a.end - b.start - b.end);
  const nearest = Math.min(...boxes.map(({ start }) => start));
  const farthest = Math.max(...boxes.map(({ end }) => end));
  const first = boxes.find(({ start }) => start === nearest);
  const last = [...boxes].reverse().find(({ end }) => end === farthest);
  if (!first || !last || (gap === undefined && (boxes.length < 3 || first === last))) return result;
  const between = boxes.filter(box => box !== first && box !== last);
  const sequence = first === last ? boxes : [first, ...between, last];
  const occupied = boxes.reduce((total, { length }) => total + length, 0);
  const space = gap ?? (last.end - first.start - occupied) / (boxes.length - 1);
  let position = first.start;
  for (const { frame, index, start, length } of sequence) {
    result[index] = shift(frame, axis, position - start);
    position += length + space;
  }
  return result;
}
