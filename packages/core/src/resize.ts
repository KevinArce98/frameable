import { HANDLE_DIRECTION, aabb, flipped, resizeAround, rotateVector } from './geometry';
import { SIDES, sizeThatFits } from './fit';
import type { Edges, Size } from './fit';
import { stopAtObstacles } from './obstacles';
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
  obstacles?: readonly Frame[];
  flip?: boolean;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function outwardEdges(box: Frame): Edges {
  return [-box.x, -box.y, box.x + box.width, box.y + box.height];
}

function roomAround(frame: Frame, bounds: Frame): Edges {
  const area = aabb(bounds);
  const own = outwardEdges(aabb({ ...frame, x: 0, y: 0 }));
  const [left, top, right, bottom] = outwardEdges({
    ...area,
    x: area.x - frame.x,
    y: area.y - frame.y,
  });
  return [
    Math.max(left, own[0]),
    Math.max(top, own[1]),
    Math.max(right, own[2]),
    Math.max(bottom, own[3]),
  ];
}

function resizeInside(frame: Frame, options: ResizeOptions): Frame {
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
    const isFlat = frame.width < 1 || frame.height < 1;
    if (widthChange * heightChange < 0 && !(options.flip && isFlat)) {
      if (options.flip) {
        width *= Math.abs(1 + heightChange);
        height *= Math.abs(1 + widthChange);
      } else if (followsWidth) width += heightChange * Math.max(frame.width, 1);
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
  const placeFrom = (origin: Frame, size: Size): Frame => {
    const signed = resizeAround(origin, anchor, size.width * signX, size.height * signY);
    return {
      ...flipped(signed, acrossX, acrossY),
      x: acrossX ? signed.x - size.width : signed.x,
      y: acrossY ? signed.y - size.height : signed.y,
      width: size.width,
      height: size.height,
    };
  };
  const place = (size: Size) => placeFrom(frame, size);
  if (!options.bounds) return place({ width, height });

  const atOrigin = { ...frame, x: 0, y: 0 };
  const edgesAt = (size: Size) => outwardEdges(aabb(placeFrom(atOrigin, size)));
  const room = roomAround(frame, options.bounds);
  const smallestScale = Math.min(1, Math.max(minWidth / width || 0, minHeight / height || 0));
  const smallest = keepRatio
    ? { width: width * smallestScale, height: height * smallestScale }
    : {
        width: hx === 0 ? width : Math.min(minWidth, width),
        height: hy === 0 ? height : Math.min(minHeight, height),
      };
  const size = sizeThatFits({ wanted: { width, height }, smallest, keepRatio, room, edgesAt });
  const placed = place(size);
  if (!acrossX && !acrossY) return placed;
  const edges = edgesAt(size);
  const fits = SIDES.every(side => edges[side] <= room[side] + 1e-6);
  return fits ? placed : resizeInside(frame, { ...options, flip: false });
}

export function resize(frame: Frame, options: ResizeOptions): Frame {
  return stopAtObstacles(frame, options, bounds =>
    resizeInside(frame, { ...options, ...(bounds ? { bounds } : {}) })
  );
}
