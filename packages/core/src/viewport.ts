import { center } from './geometry';
import { groupBounds } from './group';
import type { Frame, Point, Viewport } from './types';

export type ZoomLimits = { minZoom?: number | undefined; maxZoom?: number | undefined };

export type FitOptions = ZoomLimits & { padding?: number | undefined };

export function clampZoom(zoom: number, { minZoom = 0.1, maxZoom = 8 }: ZoomLimits = {}): number {
  return Math.min(maxZoom, Math.max(minZoom, zoom));
}

export function zoomAround(viewport: Viewport, zoom: number, anchor: Point): Required<Viewport> {
  const { zoom: currentZoom = 1, pan = { x: 0, y: 0 } } = viewport;
  const ratio = zoom / currentZoom;
  return {
    zoom,
    pan: {
      x: anchor.x - (anchor.x - pan.x) * ratio,
      y: anchor.y - (anchor.y - pan.y) * ratio,
    },
  };
}

export function fitViewport(
  target: Frame | readonly Frame[],
  size: { width: number; height: number },
  { padding = 0, ...limits }: FitOptions = {}
): Required<Viewport> | null {
  const bounds = groupBounds([target].flat());
  if (!bounds) return null;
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
