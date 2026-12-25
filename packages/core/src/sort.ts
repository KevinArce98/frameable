import { aabb, center, localToSurface, surfaceToLocal } from './geometry';
import { groupBounds } from './group';
import type { Axis, Frame, Point } from './types';

export type SortDirection = 'vertical' | 'horizontal' | 'grid';

export type SortableList<T> = {
  id: string;
  items: readonly T[];
  frame?: Frame | undefined;
  direction?: SortDirection | undefined;
  label?: string | undefined;
};

export type SortPosition = { list: string; index: number };

type Slot = { center: Point; height: number };

export type SortTarget = {
  id: string;
  direction: SortDirection;
  frame: Frame;
  slots: readonly Slot[];
};

export type ArrangeOptions = { x?: number; y?: number; columns?: number; gap?: number };

export function moveItem<T>(
  lists: readonly SortableList<T>[],
  from: SortPosition,
  to: SortPosition
): SortableList<T>[] {
  const moved = lists.find(({ id }) => id === from.list)?.items.slice(from.index, from.index + 1);
  if (!moved?.length || !lists.some(({ id }) => id === to.list)) return [...lists];
  return lists.map(list => {
    if (list.id !== from.list && list.id !== to.list) return list;
    const items = [...list.items];
    if (list.id === from.list) items.splice(from.index, 1);
    if (list.id === to.list) items.splice(to.index, 0, ...moved);
    return { ...list, items };
  });
}

export function sortTargets<T>(
  lists: readonly SortableList<T>[],
  getFrame: (item: T) => Frame
): SortTarget[] {
  return lists.flatMap(({ id, items, direction = 'vertical', ...list }) => {
    const frames = items.map(getFrame);
    const frame = list.frame ?? groupBounds(frames);
    if (!frame) return [];
    const slots = frames.map(item => ({
      center: surfaceToLocal(frame, center(item)),
      height: item.height,
    }));
    return [{ id, direction, frame, slots }];
  });
}

function distanceTo({ frame }: SortTarget, point: Point): number {
  const { x, y } = surfaceToLocal(frame, point);
  return Math.hypot(
    Math.max(Math.abs(x) - frame.width / 2, 0),
    Math.max(Math.abs(y) - frame.height / 2, 0)
  );
}

function closest<T>(candidates: readonly T[], distanceOf: (candidate: T) => number): number {
  let index = -1;
  let shortest = Infinity;
  candidates.forEach((candidate, position) => {
    const distance = distanceOf(candidate);
    if (distance >= shortest) return;
    index = position;
    shortest = distance;
  });
  return index;
}

function rowsOf(slots: readonly Slot[]): Slot[][] {
  const rows: Slot[][] = [];
  slots.forEach((slot, index) => {
    const previous = slots[index - 1];
    const row = rows.at(-1);
    if (row && previous && slot.center.x > previous.center.x) row.push(slot);
    else rows.push([slot]);
  });
  return rows;
}

function countPassedInGrid(point: Point, slots: readonly Slot[]): number {
  return rowsOf(slots).reduce((passed, row) => {
    const top = Math.min(...row.map(slot => slot.center.y - slot.height / 2));
    const bottom = Math.max(...row.map(slot => slot.center.y + slot.height / 2));
    if (point.y > bottom) return passed + row.length;
    return point.y < top ? passed : passed + row.filter(slot => point.x > slot.center.x).length;
  }, 0);
}

function countPassed(point: Point, { slots, direction }: SortTarget): number {
  if (direction === 'grid') return countPassedInGrid(point, slots);
  const axis = direction === 'horizontal' ? 'x' : 'y';
  return slots.filter(slot => point[axis] > slot.center[axis]).length;
}

export function sortPositionAt(
  point: Point,
  targets: readonly SortTarget[],
  from: SortPosition
): SortPosition {
  const target = targets[closest(targets, candidate => distanceTo(candidate, point))];
  if (!target) return from;
  const { id: list, direction, slots, frame } = target;
  const local = surfaceToLocal(frame, point);
  const passed = countPassed(local, target);
  if (list !== from.list) return { list, index: passed };
  if (passed === slots.length) return { list, index: Math.max(slots.length - 1, 0) };
  const index = closest(slots, slot => {
    const x = direction === 'vertical' ? 0 : local.x - slot.center.x;
    const y = direction === 'horizontal' ? 0 : local.y - slot.center.y;
    return Math.hypot(x, y);
  });
  return { list, index };
}

function trailingCell(slots: readonly Slot[]): Slot | null {
  const rows = rowsOf(slots);
  const lastRow = rows.at(-1);
  const column = rows[0]?.[lastRow?.length ?? 0];
  const neighbor = lastRow?.[0];
  if (!column || !neighbor) return null;
  return { center: { x: column.center.x, y: neighbor.center.y }, height: neighbor.height };
}

function slotInNextRow(
  { slots }: SortTarget,
  index: number,
  lastIndex: number,
  step: number
): number | null {
  const trailing = lastIndex === slots.length ? trailingCell(slots) : null;
  const cells = trailing ? [...slots, trailing] : slots;
  const origin = cells[Math.min(index, cells.length - 1)];
  if (!origin) return null;
  const next = closest(cells, ({ center: { x, y } }) => {
    const rows = (y - origin.center.y) * step;
    return rows > origin.height / 2 ? Math.hypot(x - origin.center.x, rows) : Infinity;
  });
  return next === -1 ? null : next;
}

function indexWithin(
  target: SortTarget,
  index: number,
  lastIndex: number,
  { x, y }: Point
): number | null {
  if (target.direction === 'grid' && y !== 0) return slotInNextRow(target, index, lastIndex, y);
  const step = target.direction === 'vertical' ? y : x;
  const next = index + step;
  return step === 0 || next < 0 || next > lastIndex ? null : next;
}

function extentsOf(frame: Frame): Record<Axis, readonly [number, number]> {
  const { x, y, width, height } = aabb(frame);
  return { x: [x, x + width], y: [y, y + height] };
}

function listBeside(
  targets: readonly SortTarget[],
  current: SortTarget,
  slotIndex: number,
  arrow: Point
): SortTarget | undefined {
  const [along, across] = arrow.x !== 0 ? (['x', 'y'] as const) : (['y', 'x'] as const);
  const slot = current.slots[Math.min(slotIndex, current.slots.length - 1)];
  const item = slot ? localToSurface(current.frame, slot.center) : center(current.frame);
  const from = extentsOf(current.frame);
  const index = closest(targets, target => {
    const to = extentsOf(target.frame);
    const gap = arrow[along] > 0 ? to[along][0] - from[along][1] : from[along][0] - to[along][1];
    if (target === current || gap < -1e-6) return Infinity;
    const [start, end] = to[across];
    return Math.hypot(gap, Math.max(start - item[across], item[across] - end, 0));
  });
  return targets[index];
}

export function nextSortPosition(
  arrow: Point,
  targets: readonly SortTarget[],
  current: SortPosition,
  from: SortPosition
): SortPosition {
  const target = targets.find(({ id }) => id === current.list);
  if (!target) return current;
  const lastIndexOf = ({ id, slots }: SortTarget) =>
    id === from.list ? slots.length - 1 : slots.length;
  const index = indexWithin(target, current.index, lastIndexOf(target), arrow);
  if (index !== null) return { list: target.id, index };

  const beside = listBeside(targets, target, current.index, arrow);
  if (!beside) return current;
  const lastIndex = lastIndexOf(beside);
  const crossStep = beside.direction === 'vertical' ? arrow.x : arrow.y;
  if (beside.direction !== 'grid' && crossStep !== 0)
    return { list: beside.id, index: Math.min(current.index, lastIndex) };
  return { list: beside.id, index: arrow.x + arrow.y > 0 ? 0 : lastIndex };
}

export function arrangeFrames(
  sizes: readonly Pick<Frame, 'width' | 'height'>[],
  { x = 0, y = 0, columns = 1, gap = 0 }: ArrangeOptions = {}
): Frame[] {
  const columnOf = (index: number) => index % columns;
  const rowOf = (index: number) => Math.floor(index / columns);
  const widths: number[] = [];
  const heights: number[] = [];
  sizes.forEach(({ width, height }, index) => {
    widths[columnOf(index)] = Math.max(widths[columnOf(index)] ?? 0, width);
    heights[rowOf(index)] = Math.max(heights[rowOf(index)] ?? 0, height);
  });
  const startsOf = (lengths: number[], origin: number) => {
    let position = origin;
    return lengths.map(length => {
      const start = position;
      position += length + gap;
      return start;
    });
  };
  const lefts = startsOf(widths, x);
  const tops = startsOf(heights, y);
  return sizes.map(({ width, height }, index) => ({
    x: lefts[columnOf(index)] ?? x,
    y: tops[rowOf(index)] ?? y,
    width,
    height,
    rotation: 0,
  }));
}
