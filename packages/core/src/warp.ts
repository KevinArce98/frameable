import { aabb, boundsOfPoints, localToSurface, rotateVector } from './geometry';
import type { Quad } from './geometry';
import { unshearVector } from './shear';
import { toStyle } from './style';
import type { FrameStyle } from './style';
import type { Frame, Point } from './types';

export type Corner = 'nw' | 'ne' | 'se' | 'sw';

export type Warp = Partial<Record<Corner, Point>>;

export const CORNERS: readonly Corner[] = ['nw', 'ne', 'se', 'sw'];

const MIN_TURN = 0.02;
const ROUNDING = 1e-9;
const NO_OFFSET: Point = { x: 0, y: 0 };

function unitQuad({ nw = NO_OFFSET, ne = NO_OFFSET, se = NO_OFFSET, sw = NO_OFFSET }: Warp): Quad {
  return [
    { x: nw.x, y: nw.y },
    { x: 1 + ne.x, y: ne.y },
    { x: 1 + se.x, y: 1 + se.y },
    { x: sw.x, y: 1 + sw.y },
  ];
}

function turns([a, b, c, d]: Quad): number[] {
  const turnAt = (before: Point, corner: Point, after: Point) =>
    (corner.x - before.x) * (after.y - corner.y) - (corner.y - before.y) * (after.x - corner.x);
  return [turnAt(d, a, b), turnAt(a, b, c), turnAt(b, c, d), turnAt(c, d, a)];
}

export function isWarped(warp: Warp | undefined): warp is Warp {
  return CORNERS.some(corner => {
    const offset = warp?.[corner];
    return offset !== undefined && (offset.x !== 0 || offset.y !== 0);
  });
}

function shareBeforeFold(from: Warp, to: Warp): { share: number; side: number } {
  const before = turns(unitQuad(from));
  const shares = turns(unitQuad(to)).map((turn, side) => {
    const start = before[side] ?? turn;
    if (turn >= MIN_TURN - ROUNDING || turn >= start) return 1;
    return start <= MIN_TURN ? 0 : (start - MIN_TURN) / (start - turn);
  });
  const share = Math.min(...shares);
  return { share, side: shares.indexOf(share) };
}

export function moveCorner(frame: Frame, warp: Warp, corner: Corner, delta: Point): Warp {
  const { width, height } = frame;
  if (width === 0 || height === 0) return warp;
  const local = unshearVector(frame, rotateVector(delta, -frame.rotation));
  const movedBy = (from: Warp, { x, y }: Point, share = 1): Warp => {
    const offset = from[corner] ?? NO_OFFSET;
    return {
      ...from,
      [corner]: { x: offset.x + (x / width) * share, y: offset.y + (y / height) * share },
    };
  };
  const { share, side } = shareBeforeFold(warp, movedBy(warp, local));
  const reached = movedBy(warp, local, share);
  if (share === 1) return reached;

  const turnAt = (candidate: Warp) => turns(unitQuad(candidate))[side] ?? 0;
  const towards = {
    x: turnAt(movedBy(reached, { x: 1, y: 0 })) - turnAt(reached),
    y: turnAt(movedBy(reached, { x: 0, y: 1 })) - turnAt(reached),
  };
  const steepness = towards.x ** 2 + towards.y ** 2;
  if (steepness === 0) return reached;
  const inwards = ((local.x * towards.x + local.y * towards.y) * (1 - share)) / steepness;
  const slide = {
    x: local.x * (1 - share) - towards.x * inwards,
    y: local.y * (1 - share) - towards.y * inwards,
  };
  return movedBy(reached, slide, shareBeforeFold(reached, movedBy(reached, slide)).share);
}

export function warpedCorners(frame: Frame, warp: Warp = {}): Quad {
  const place = ({ x, y }: Point) =>
    localToSurface(frame, { x: (x - 0.5) * frame.width, y: (y - 0.5) * frame.height });
  const [nw, ne, se, sw] = unitQuad(warp);
  return [place(nw), place(ne), place(se), place(sw)];
}

export function warpedBounds(frame: Frame, warp?: Warp): Frame {
  return isWarped(warp) ? boundsOfPoints(warpedCorners(frame, warp)) : aabb(frame);
}

export function warpMatrix3d({ width, height }: Frame, warp: Warp): string | null {
  const [nw, ne, se, sw] = unitQuad(warp);
  const right = { x: ne.x - se.x, y: ne.y - se.y };
  const bottom = { x: sw.x - se.x, y: sw.y - se.y };
  const excess = { x: nw.x - ne.x + se.x - sw.x, y: nw.y - ne.y + se.y - sw.y };
  const area = right.x * bottom.y - bottom.x * right.y;
  const g = (excess.x * bottom.y - bottom.x * excess.y) / area;
  const h = (right.x * excess.y - excess.x * right.y) / area;

  const row = (start: number, alongX: number, alongY: number, size: number) => {
    const perX = (alongX - start + g * alongX - g / 2) * size;
    const perY = (alongY - start + h * alongY - h / 2) * size;
    const atCenter = (start - 0.5) * size + (perX + perY) / 2;
    return [perX / width, perY / height, atCenter];
  };
  const [a = 1, c = 0, e = 0] = row(nw.x, ne.x, sw.x, width);
  const [b = 0, d = 1, f = 0] = row(nw.y, ne.y, sw.y, height);
  const depth = 1 + (g + h) / 2;
  const entries = [a, b, 0, g / width, c, d, 0, h / height, 0, 0, 1, 0, e, f, 0, depth];
  return entries.every(Number.isFinite) ? `matrix3d(${entries.join(', ')})` : null;
}

export function toWarpedStyle(frame: Frame, warp?: Warp): FrameStyle {
  const style = toStyle(frame);
  if (!isWarped(warp) || frame.width === 0 || frame.height === 0) return style;
  const matrix = warpMatrix3d(frame, warp);
  if (matrix === null) return style;
  return {
    ...style,
    transform: style.transform === 'none' ? matrix : `${style.transform} ${matrix}`,
  };
}
