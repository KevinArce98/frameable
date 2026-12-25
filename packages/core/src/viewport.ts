import { aabb, center } from './geometry';
import { groupBounds } from './group';
import type { Frame, Point, Viewport } from './types';

export type ZoomLimits = { minZoom?: number | undefined; maxZoom?: number | undefined };

export type FitOptions = ZoomLimits & { padding?: number | undefined };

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
  const zoom = clampZoom(
    Math.min(
      (size.width - 2 * padding) / (bounds.width || 1),
      (size.height - 2 * padding) / (bounds.height || 1)
    ),
    limits
  );
  const middle = center(bounds);
  return {
    zoom,
    pan: { x: size.width / 2 - middle.x * zoom, y: size.height / 2 - middle.y * zoom },
  };
}
