import { applyBounds } from './constraints';
import { aabb, frameDelta } from './geometry';
import { groupBounds } from './group';
import type { Axis, Constraints, Frame, Point } from './types';

export type AvoidOptions = { bounds?: Frame | undefined; axis?: Axis | undefined };

type Limits = Pick<Constraints, 'bounds' | 'obstacles'>;

type Span = readonly [low: number, high: number];

type Spot = { x: Span; y: Span };

const TOUCHING = 1e-6;

function isInside(value: number, [low, high]: Span): boolean {
  return value > low + TOUCHING && value < high - TOUCHING;
}

function reaches(value: number, [low, high]: Span): boolean {
  return value >= low - TOUCHING && value <= high + TOUCHING;
}

function spotOf({ x, y, width, height }: Frame, moving: Frame): Spot {
  return { x: [x - moving.width, x + width], y: [y - moving.height, y + height] };
}

function boxesOverlap(a: Frame, b: Frame): boolean {
  const spot = spotOf(a, b);
  return isInside(b.x, spot.x) && isInside(b.y, spot.y);
}

export function overlapsAny(frame: Frame, obstacles: readonly Frame[]): boolean {
  const box = aabb(frame);
  return obstacles.some(obstacle => boxesOverlap(aabb(obstacle), box));
}

function placesInside(size: number, start: number, areaSize: number): Span {
  const end = start + areaSize - size;
  return [Math.min(start, end), Math.max(start, end)];
}

const ANYWHERE: Span = [-Infinity, Infinity];

function closestPlace(box: Frame, spots: readonly Spot[], area?: Frame, axis?: Axis): Point | null {
  const allowed = {
    x: area ? placesInside(box.width, area.x, area.width) : ANYWHERE,
    y: area ? placesInside(box.height, area.y, area.height) : ANYWHERE,
  };
  const downwards = [...spots].sort((a, b) => a.y[0] - b.y[0]);
  const upwards = [...spots].sort((a, b) => b.y[1] - a.y[1]);
  const freeHeights = (x: number) => {
    const isBeside = (spot: Spot) => isInside(x, spot.x);
    const passBy = (side: 0 | 1) => (y: number, spot: Spot) =>
      isInside(y, spot.y) ? spot.y[side] : y;
    return [
      downwards.filter(isBeside).reduce(passBy(1), box.y),
      upwards.filter(isBeside).reduce(passBy(0), box.y),
    ];
  };
  const detour = (x: number) => Math.abs(x - box.x);
  const columns = [...new Set([box.x, ...(axis === 'y' ? [] : spots.flatMap(spot => spot.x))])]
    .filter(x => reaches(x, allowed.x))
    .sort((a, b) => detour(a) - detour(b));
  let closest: Point | null = null;
  let shortest = Infinity;
  for (const x of columns) {
    if (detour(x) >= shortest) break;
    for (const y of freeHeights(x)) {
      const distance = Math.hypot(x - box.x, y - box.y);
      if (distance >= shortest || !reaches(y, allowed.y) || (axis === 'x' && y !== box.y)) continue;
      closest = { x, y };
      shortest = distance;
    }
  }
  return closest;
}

export function avoidFrames(
  frame: Frame,
  obstacles: readonly Frame[],
  { bounds, axis }: AvoidOptions = {}
): Frame | null {
  const placed = applyBounds(frame, bounds);
  const box = aabb(placed);
  const spots = obstacles.map(obstacle => spotOf(aabb(obstacle), box));
  if (!spots.some(({ x, y }) => isInside(box.x, x) && isInside(box.y, y))) return placed;
  const place = closestPlace(box, spots, bounds && aabb(bounds), axis);
  return place && { ...placed, x: placed.x + place.x - box.x, y: placed.y + place.y - box.y };
}

export function placeWithin(
  frame: Frame,
  { bounds, obstacles }: Limits,
  from: Frame,
  axis?: Axis
): Frame {
  if (!obstacles?.length) return applyBounds(frame, bounds);
  return avoidFrames(frame, obstacles, { bounds, axis }) ?? from;
}

function roomFor(frame: Frame, wanted: Frame, bounds: Frame | undefined): Frame {
  const reached = groupBounds([frame, wanted]) ?? frame;
  const reach = reached.width + reached.height;
  const area = bounds && aabb(bounds);
  const x = Math.max(reached.x - reach, area?.x ?? -Infinity);
  const y = Math.max(reached.y - reach, area?.y ?? -Infinity);
  const right = Math.min(reached.x + reached.width + reach, area ? area.x + area.width : Infinity);
  const bottom = Math.min(
    reached.y + reached.height + reach,
    area ? area.y + area.height : Infinity
  );
  return { x, y, width: right - x, height: bottom - y, rotation: 0 };
}

function roomBeside(obstacle: Frame, frame: Frame, room: Frame): Frame[] {
  const rooms: Frame[] = [];
  const right = obstacle.x + obstacle.width;
  const bottom = obstacle.y + obstacle.height;
  if (frame.x + frame.width <= obstacle.x + TOUCHING)
    rooms.push({ ...room, width: obstacle.x - room.x });
  if (right <= frame.x + TOUCHING)
    rooms.push({ ...room, x: right, width: room.x + room.width - right });
  if (frame.y + frame.height <= obstacle.y + TOUCHING)
    rooms.push({ ...room, height: obstacle.y - room.y });
  if (bottom <= frame.y + TOUCHING)
    rooms.push({ ...room, y: bottom, height: room.y + room.height - bottom });
  return rooms;
}

function differenceBetween(a: Frame, b: Frame): number {
  return Object.values(frameDelta(a, b)).reduce<number>(
    (sum, change) => sum + Math.abs(Number(change)),
    0
  );
}

export function stopAtObstacles(
  frame: Frame,
  { bounds, obstacles = [] }: Limits,
  changeInside: (room: Frame | undefined) => Frame
): Frame {
  const wanted = changeInside(bounds);
  const own = aabb(frame);
  const boxes = obstacles.map(aabb).filter(box => !boxesOverlap(box, own));
  const obstacleOf = (next: Frame) => {
    const reached = aabb(next);
    return boxes.find(box => boxesOverlap(box, reached));
  };
  let next = wanted;
  let room = roomFor(frame, wanted, bounds);
  for (let hit = obstacleOf(next), tries = boxes.length; hit; hit = obstacleOf(next), tries -= 1) {
    if (tries === 0) return frame;
    let shortest = Infinity;
    for (const smaller of roomBeside(hit, own, room)) {
      const changed = changeInside(smaller);
      const difference = differenceBetween(wanted, changed);
      if (difference >= shortest) continue;
      shortest = difference;
      next = changed;
      room = smaller;
    }
  }
  return next;
}

export function changeAmongObstacles(
  limits: Limits,
  changeInside: (room: Frame | undefined) => Frame,
  placeNear: (wanted: Frame) => Frame
): Frame {
  const wanted = changeInside(limits.bounds);
  if (!overlapsAny(wanted, limits.obstacles ?? [])) return wanted;
  return stopAtObstacles(placeNear(wanted), limits, changeInside);
}

export function smallerSize(a: Frame, b: Frame): Pick<Frame, 'width' | 'height'> {
  return { width: Math.min(a.width, b.width), height: Math.min(a.height, b.height) };
}
