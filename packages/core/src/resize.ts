import { HANDLE_DIRECTION, aabb, flipped, resizeAround, rotateVector } from './geometry';
import { unshearVector } from './shear';
import type { Frame, Handle, Point } from './types';

export type ResizeOptions = {
  handle: Handle;
  delta: Point;
  preserveAspect?: boolean;
  aspectRatio?: number | undefined;
  fromCenter?: boolean;
  minWidth?: number;
  minHeight?: number;
  maxWidth?: number;
  maxHeight?: number;
  bounds?: Frame;
  flip?: boolean;
};

type Size = { width: number; height: number };

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

const SIDES = [0, 1, 2, 3] as const;

function outwardEdges(box: Frame): readonly [number, number, number, number] {
  return [-box.x, -box.y, box.x + box.width, box.y + box.height];
}

export function resize(frame: Frame, options: ResizeOptions): Frame {
  const [hx, hy] = HANDLE_DIRECTION[options.handle];
  const local = unshearVector(frame, rotateVector(options.delta, -frame.rotation));
  const factor = options.fromCenter ? 2 : 1;
  const minWidth = options.minWidth ?? 0;
  const minHeight = options.minHeight ?? 0;
  const maxWidth = options.maxWidth ?? Infinity;
  const maxHeight = options.maxHeight ?? Infinity;

  let width = hx === 0 ? frame.width : frame.width + hx * local.x * factor;
  let height = hy === 0 ? frame.height : frame.height + hy * local.y * factor;

  const ratio =
    options.aspectRatio ?? (options.preserveAspect ? frame.width / frame.height : undefined);
  const keepRatio = ratio !== undefined && ratio > 0 && ratio < Infinity;
  const widthChange = (width - frame.width) / Math.max(frame.width, 1);
  const heightChange = (height - frame.height) / Math.max(frame.height, 1);
  const acrossX = Boolean(options.flip) && width < 0;
  const acrossY = Boolean(options.flip) && height < 0;
  if (acrossX) width = -width;
  if (acrossY) height = -height;

  if (keepRatio) {
    const followsWidth = hy === 0 || (hx !== 0 && Math.abs(widthChange) >= Math.abs(heightChange));
    if (widthChange * heightChange < 0 && !acrossX && !acrossY) {
      if (followsWidth) width += heightChange * Math.max(frame.width, 1);
      else height += widthChange * Math.max(frame.height, 1);
    }
    if (followsWidth) height = width / ratio;
    else width = height * ratio;
  }

  width = clamp(width, minWidth, maxWidth);
  height = clamp(height, minHeight, maxHeight);
  if (keepRatio) {
    const fromWidth = width / ratio;
    if (fromWidth >= minHeight && fromWidth <= maxHeight) height = fromWidth;
    else width = clamp(height * ratio, minWidth, maxWidth);
  }

  const anchor = options.fromCenter ? ([0, 0] as const) : ([-hx, -hy] as const);
  const signX = acrossX ? -1 : 1;
  const signY = acrossY ? -1 : 1;
  const place = (size: Size): Frame => {
    const signed = resizeAround(frame, anchor, size.width * signX, size.height * signY);
    return {
      ...flipped(signed, acrossX, acrossY),
      x: acrossX ? signed.x - size.width : signed.x,
      y: acrossY ? signed.y - size.height : signed.y,
      width: size.width,
      height: size.height,
    };
  };
  const { bounds } = options;
  if (!bounds) return place({ width, height });

  const boundsEdges = outwardEdges(bounds);
  const initialEdges = outwardEdges(aabb(frame));
  const growInside = (from: Size, to: Size): Size => {
    const start = outwardEdges(aabb(place(from)));
    const end = outwardEdges(aabb(place(to)));
    let excess = 0;
    for (const side of SIDES) {
      const growth = end[side] - start[side];
      const room = Math.max(Math.max(boundsEdges[side], initialEdges[side]) - start[side], 0);
      if (growth > room + 1e-10) excess = Math.max(excess, (growth - room) / growth);
    }
    return {
      width: to.width - (to.width - from.width) * excess,
      height: to.height - (to.height - from.height) * excess,
    };
  };

  const placeInside = (): Frame => {
    if (keepRatio) {
      const smallest = Math.min(1, Math.max(minWidth / width || 0, minHeight / height || 0));
      return place(
        growInside({ width: width * smallest, height: height * smallest }, { width, height })
      );
    }
    const start = {
      width: acrossX ? minWidth : Math.min(width, clamp(frame.width, minWidth, maxWidth)),
      height: acrossY ? minHeight : Math.min(height, clamp(frame.height, minHeight, maxHeight)),
    };
    const both = growInside(start, { width, height });
    const wider = growInside(both, { width, height: both.height });
    return place(growInside(wider, { width: wider.width, height }));
  };

  const placed = placeInside();
  if (!acrossX && !acrossY) return placed;
  const edges = outwardEdges(aabb(placed));
  const fits = SIDES.every(
    side => edges[side] <= Math.max(boundsEdges[side], initialEdges[side]) + 1e-6
  );
  return fits ? placed : resize(frame, { ...options, flip: false });
}
