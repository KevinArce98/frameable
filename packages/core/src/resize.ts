import { HANDLE_DIRECTION, aabb, flipped, resizeAround, rotateVector } from './geometry';
import { SIDES, sizeThatFits } from './fit';
import type { Edges, Size } from './fit';
import { clamp } from './numeric';
import { stopAtObstacles } from './obstacles';
import { unshearVector } from './shear';
import type { Frame, Handle, Point } from './types';

export type ResizeOptions = {
  handle: Handle;
  delta: Point;
  preserveAspect?: boolean | undefined;
  aspectRatio?: number | undefined;
  fromCenter?: boolean | undefined;
  minWidth?: number | undefined;
  minHeight?: number | undefined;
  maxWidth?: number | undefined;
  maxHeight?: number | undefined;
  bounds?: Frame | undefined;
  obstacles?: readonly Frame[] | undefined;
  flip?: boolean | undefined;
};

type Limits = { minWidth: number; minHeight: number; maxWidth: number; maxHeight: number };

type Pull = { size: number; base: number; change: number };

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

function limitsOf(options: ResizeOptions): Limits {
  return {
    minWidth: options.minWidth ?? 0,
    minHeight: options.minHeight ?? 0,
    maxWidth: options.maxWidth ?? Infinity,
    maxHeight: options.maxHeight ?? Infinity,
  };
}

function ratioToKeep(frame: Frame, { aspectRatio, preserveAspect }: ResizeOptions): number | null {
  const ratio = aspectRatio ?? (preserveAspect ? frame.width / frame.height : 0);
  return ratio > 0 && ratio < Infinity ? ratio : null;
}

function pulledSize(frame: Frame, { handle, delta, fromCenter }: ResizeOptions): Size {
  const [hx, hy] = HANDLE_DIRECTION[handle];
  const local = unshearVector(frame, rotateVector(delta, -frame.rotation));
  const factor = fromCenter ? 2 : 1;
  return {
    width: hx === 0 ? frame.width : frame.width + hx * local.x * factor,
    height: hy === 0 ? frame.height : frame.height + hy * local.y * factor,
  };
}

function leadingSize(frame: Frame, lead: Pull, otherChange: number, flip: boolean): number {
  const isOpposed = lead.change * otherChange < 0;
  if (!flip) return isOpposed ? lead.size + otherChange * lead.base : lead.size;
  const isFlat = frame.width < 1 || frame.height < 1;
  return Math.abs(lead.size) * (isOpposed && !isFlat ? Math.abs(1 + otherChange) : 1);
}

function sizeWithRatio(
  frame: Frame,
  pulled: Size,
  ratio: number,
  { handle, flip }: ResizeOptions
): Size {
  const [hx, hy] = HANDLE_DIRECTION[handle];
  const pullOf = (side: 'width' | 'height'): Pull => {
    const base = Math.max(frame[side], 1);
    return { size: pulled[side], base, change: (pulled[side] - frame[side]) / base };
  };
  const across = pullOf('width');
  const down = pullOf('height');
  const followsWidth = hy === 0 || (hx !== 0 && Math.abs(across.change) >= Math.abs(down.change));
  if (followsWidth) {
    const width = leadingSize(frame, across, down.change, Boolean(flip));
    return { width, height: width / ratio };
  }
  const height = leadingSize(frame, down, across.change, Boolean(flip));
  return { width: height * ratio, height };
}

function limitedSize(size: Size, ratio: number | null, limits: Limits): Size {
  const { minWidth, minHeight, maxWidth, maxHeight } = limits;
  const width = clamp(size.width, minWidth, maxWidth);
  const height = clamp(size.height, minHeight, maxHeight);
  if (ratio === null) return { width, height };
  const fromWidth = width / ratio;
  return fromWidth >= minHeight && fromWidth <= maxHeight
    ? { width, height: fromWidth }
    : { width: clamp(height * ratio, minWidth, maxWidth), height };
}

function smallestSize(
  { width, height }: Size,
  handle: Handle,
  keepRatio: boolean,
  { minWidth, minHeight }: Limits
): Size {
  if (keepRatio) {
    const scale = Math.min(1, Math.max(minWidth / width || 0, minHeight / height || 0));
    return { width: width * scale, height: height * scale };
  }
  const [hx, hy] = HANDLE_DIRECTION[handle];
  return {
    width: hx === 0 ? width : Math.min(minWidth, width),
    height: hy === 0 ? height : Math.min(minHeight, height),
  };
}

function placerFor(
  { handle, fromCenter }: ResizeOptions,
  acrossX: boolean,
  acrossY: boolean
): (origin: Frame, size: Size) => Frame {
  const [hx, hy] = HANDLE_DIRECTION[handle];
  const anchor = fromCenter ? ([0, 0] as const) : ([-hx, -hy] as const);
  return (origin, { width, height }) => {
    const signed = resizeAround(
      origin,
      anchor,
      acrossX ? -width : width,
      acrossY ? -height : height
    );
    return {
      ...flipped(signed, acrossX, acrossY),
      x: acrossX ? signed.x - width : signed.x,
      y: acrossY ? signed.y - height : signed.y,
      width,
      height,
    };
  };
}

function resizeInside(frame: Frame, options: ResizeOptions): Frame {
  const { handle, bounds, flip } = options;
  const limits = limitsOf(options);
  const ratio = ratioToKeep(frame, options);
  const pulled = pulledSize(frame, options);
  const acrossX = Boolean(flip) && pulled.width < 0;
  const acrossY = Boolean(flip) && pulled.height < 0;
  const unlimited =
    ratio === null
      ? {
          width: acrossX ? -pulled.width : pulled.width,
          height: acrossY ? -pulled.height : pulled.height,
        }
      : sizeWithRatio(frame, pulled, ratio, options);
  const wanted = limitedSize(unlimited, ratio, limits);
  const place = placerFor(options, acrossX, acrossY);
  if (!bounds) return place(frame, wanted);

  const keepRatio = ratio !== null;
  const atOrigin = { ...frame, x: 0, y: 0 };
  const edgesAt = (size: Size) => outwardEdges(aabb(place(atOrigin, size)));
  const room = roomAround(frame, bounds);
  const smallest = smallestSize(wanted, handle, keepRatio, limits);
  const size = sizeThatFits({ wanted, smallest, keepRatio, room, edgesAt });
  const placed = place(frame, size);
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
