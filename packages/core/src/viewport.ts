import { offsetInside } from './constraints';
import { aabb, center } from './geometry';
import { groupBounds } from './group';
import type { Frame, Point, Viewport } from './types';

export type ZoomLimits = { minZoom?: number | undefined; maxZoom?: number | undefined };

type Insets = { top: number; right: number; bottom: number; left: number };

export type Padding = number | { [Side in keyof Insets]?: number | undefined };

export type RevealOptions = { padding?: Padding | undefined };

export type FitOptions = ZoomLimits & RevealOptions;

function insetsOf(padding: Padding): Insets {
  if (typeof padding === 'number')
    return { top: padding, right: padding, bottom: padding, left: padding };
  const { top = 0, right = 0, bottom = 0, left = 0 } = padding;
  return { top, right, bottom, left };
}

export function clampZoom(zoom: number, { minZoom = 0.1, maxZoom = 8 }: ZoomLimits = {}): number {
  return Math.min(maxZoom, Math.max(minZoom, Number.isNaN(zoom) ? 1 : zoom));
}

function isUsableZoom(zoom: number): boolean {
  return zoom > 0 && zoom < Infinity;
}

export function zoomAround(viewport: Viewport, zoom: number, anchor: Point): Required<Viewport> {
  const { zoom: storedZoom = 1, pan: storedPan = { x: 0, y: 0 } } = viewport;
  const currentZoom = isUsableZoom(storedZoom) ? storedZoom : 1;
  const pan = {
    x: Number.isFinite(storedPan.x) ? storedPan.x : 0,
    y: Number.isFinite(storedPan.y) ? storedPan.y : 0,
  };
  if (!isUsableZoom(zoom)) return { zoom: currentZoom, pan };
  const ratio = zoom / currentZoom;
  return {
    zoom,
    pan: {
      x: anchor.x - (anchor.x - pan.x) * ratio,
      y: anchor.y - (anchor.y - pan.y) * ratio,
    },
  };
}

type Size = { width: number; height: number };

function clampAxis(pan: number, start: number, length: number, visible: number): number {
  if (length <= visible) return (visible - length) / 2 - start;
  return Math.min(0 - start, Math.max(visible - start - length, pan));
}

export function clampViewport(
  { zoom = 1, pan = { x: 0, y: 0 } }: Viewport,
  size: Size,
  bounds: Frame
): Required<Viewport> {
  const box = aabb(bounds);
  return {
    zoom,
    pan: {
      x: clampAxis(pan.x, box.x * zoom, box.width * zoom, size.width),
      y: clampAxis(pan.y, box.y * zoom, box.height * zoom, size.height),
    },
  };
}

export function interpolateViewport(
  from: Required<Viewport>,
  to: Required<Viewport>,
  progress: number
): Required<Viewport> {
  if (progress >= 1) return to;
  const zoom = from.zoom * (to.zoom / from.zoom) ** progress;
  const zoomChange = to.zoom - from.zoom;
  const share =
    Math.abs(zoomChange) < 1e-6 * from.zoom ? progress : (zoom - from.zoom) / zoomChange;
  return {
    zoom,
    pan: {
      x: from.pan.x + (to.pan.x - from.pan.x) * share,
      y: from.pan.y + (to.pan.y - from.pan.y) * share,
    },
  };
}

export function fitViewport(
  target: Frame | readonly Frame[],
  size: Size,
  { padding = 0, ...limits }: FitOptions = {}
): Required<Viewport> | null {
  const bounds = groupBounds([target].flat());
  if (!bounds || !(size.width > 0 && size.height > 0)) return null;
  const { top, right, bottom, left } = insetsOf(padding);
  const zoom = clampZoom(
    Math.min(
      (size.width - left - right) / (bounds.width || 1),
      (size.height - top - bottom) / (bounds.height || 1)
    ),
    limits
  );
  const middle = center(bounds);
  return {
    zoom,
    pan: {
      x: (size.width + left - right) / 2 - middle.x * zoom,
      y: (size.height + top - bottom) / 2 - middle.y * zoom,
    },
  };
}

export function visibleFrame(
  { zoom = 1, pan = { x: 0, y: 0 } }: Viewport,
  { width, height }: Size
): Frame {
  return {
    x: (0 - pan.x) / zoom,
    y: (0 - pan.y) / zoom,
    width: width / zoom,
    height: height / zoom,
    rotation: 0,
  };
}

export function revealViewport(
  { zoom = 1, pan = { x: 0, y: 0 } }: Viewport,
  size: Size,
  target: Frame | readonly Frame[],
  { padding = 0 }: RevealOptions = {}
): Required<Viewport> {
  const box = groupBounds([target].flat());
  if (!box) return { zoom, pan };
  const { top, right, bottom, left } = insetsOf(padding);
  const shift = (start: number, length: number, from: number, room: number) =>
    offsetInside(start * zoom, length * zoom, from, Math.max(room, 0));
  return {
    zoom,
    pan: {
      x: pan.x + shift(box.x + pan.x / zoom, box.width, left, size.width - left - right),
      y: pan.y + shift(box.y + pan.y / zoom, box.height, top, size.height - top - bottom),
    },
  };
}
