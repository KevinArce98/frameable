import { corners, surfaceToLocal } from './geometry';
import type { Quad } from './geometry';
import { isSkewed } from './shear';
import type { Frame, Point } from './types';

export type SelectionMode = 'intersect' | 'contain';

export function marqueeFrame(a: Point, b: Point): Frame {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
    rotation: 0,
  };
}

function project(points: Point[], axis: Point): [number, number] {
  let min = Infinity;
  let max = -Infinity;
  for (const point of points) {
    const value = point.x * axis.x + point.y * axis.y;
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  return [min, max];
}

type Projection = { axis: Point; range: readonly [number, number] };

function separatingAxes([a, b, c]: Quad): Point[] {
  const across = { x: b.x - a.x, y: b.y - a.y };
  const down = { x: c.x - b.x, y: c.y - b.y };
  const isFlat = ({ x, y }: Point) => x === 0 && y === 0;
  if (isFlat(across) && isFlat(down))
    return [
      { x: 1, y: 0 },
      { x: 0, y: 1 },
    ];
  const normalOf = (edge: Point, other: Point) =>
    isFlat(edge) ? other : { x: -edge.y, y: edge.x };
  return [normalOf(across, down), normalOf(down, across)];
}

function areApart([minA, maxA]: readonly number[], [minB, maxB]: readonly number[]): boolean {
  return (maxA ?? 0) < (minB ?? 0) || (maxB ?? 0) < (minA ?? 0);
}

function intersectionTest(frame: Frame): (other: Frame) => boolean {
  const quad = corners(frame);
  const own = separatingAxes(quad).map((axis): Projection => ({
    axis,
    range: project(quad, axis),
  }));
  return other => {
    const otherQuad = corners(other);
    return (
      !own.some(({ axis, range }) => areApart(range, project(otherQuad, axis))) &&
      !separatingAxes(otherQuad).some(axis =>
        areApart(project(quad, axis), project(otherQuad, axis))
      )
    );
  };
}

export function framesIntersect(a: Frame, b: Frame): boolean {
  return intersectionTest(a)(b);
}

export function frameContains(outer: Frame, inner: Frame): boolean {
  const epsilon = 1e-9;
  return corners(inner).every(point => {
    const local = surfaceToLocal(outer, point);
    return (
      Math.abs(local.x) <= outer.width / 2 + epsilon &&
      Math.abs(local.y) <= outer.height / 2 + epsilon
    );
  });
}

export function selectInMarquee<T>(
  items: readonly T[],
  marquee: Frame,
  getFrame: (item: T) => Frame,
  mode: SelectionMode = 'intersect'
): T[] {
  if (mode === 'contain') return items.filter(item => frameContains(marquee, getFrame(item)));
  const meetsMarquee = intersectionTest(marquee);
  const isUpright = (frame: Frame) => frame.rotation === 0 && !isSkewed(frame);
  const right = marquee.x + marquee.width;
  const bottom = marquee.y + marquee.height;
  return items.filter(item => {
    const frame = getFrame(item);
    if (!isUpright(marquee) || !isUpright(frame)) return meetsMarquee(frame);
    const { x, y, width, height } = frame;
    return x <= right && x + width >= marquee.x && y <= bottom && y + height >= marquee.y;
  });
}

export type SelectionModifiers = { shift?: boolean | undefined; alt?: boolean | undefined };

export function combineSelection(
  base: readonly string[],
  hits: readonly string[],
  modifiers: SelectionModifiers = {}
): string[] {
  if (modifiers.alt) {
    const removed = new Set(hits);
    return base.filter(id => !removed.has(id));
  }
  if (modifiers.shift) {
    const present = new Set(base);
    return [...base, ...hits.filter(id => !present.has(id))];
  }
  return [...hits];
}

export function toggleSelection(selected: readonly string[], id: string): string[] {
  return selected.includes(id) ? selected.filter(item => item !== id) : [...selected, id];
}
