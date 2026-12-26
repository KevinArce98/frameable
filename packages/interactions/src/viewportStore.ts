import {
  clampViewport,
  clampZoom,
  fitViewport,
  fromViewport,
  glideOffset,
  interpolateViewport,
  revealViewport,
  screenDeltaToSurface,
  screenToSurface,
  zoomAround,
} from 'frameable-core';
import type {
  FitOptions,
  Frame,
  Point,
  PointSample,
  RevealOptions,
  Viewport,
} from 'frameable-core';
import { onNextFrame } from './batch';
import type { Batch } from './batch';
import { distance } from './events';
import { planGlide } from './inertia';
import { prefersReducedMotion } from './motion';
import { measureSurface } from './surface';
import type { SurfaceHandle } from './surface';
import type { AnimationOptions, ViewportOptions } from './viewportOptions';

type View = Required<Viewport>;

type StoreHost = {
  options: () => ViewportOptions;
  surface: () => SurfaceHandle;
  view: () => Window;
  batch?: Batch | undefined;
};

export type ViewportStore = {
  current: () => View;
  toLocal: (client: Point) => Point;
  contentUnder: (client: Point) => Point;
  change: (requested: View) => void;
  panBy: (screenDelta: Point) => void;
  zoomTo: (zoom: number, point?: Point, options?: AnimationOptions) => void;
  fit: (target: Frame | readonly Frame[], options?: FitOptions & AnimationOptions) => void;
  reveal: (target: Frame | readonly Frame[], options?: RevealOptions & AnimationOptions) => void;
  glideOn: (samples: readonly PointSample[]) => void;
  stopAnimation: () => void;
  cancel: () => void;
};

export type ViewportPart = {
  element: HTMLElement;
  options: () => ViewportOptions;
  store: ViewportStore;
};

const PENDING_MS = 150;

function isNear(a: View, b: View): boolean {
  return Math.abs(a.zoom - b.zoom) <= 0.01 && distance(a.pan, b.pan) <= 1;
}

function visiblePartOf(element: HTMLElement) {
  const { scrollLeft, scrollTop, clientWidth: width, clientHeight: height } = element;
  return { scroll: { x: scrollLeft, y: scrollTop }, size: { width, height } };
}

export function createViewportStore({ options, surface, view, batch }: StoreHost): ViewportStore {
  let pending: { rendered: Viewport; viewport: View } | null = null;
  let forgetting: ReturnType<typeof setTimeout> | undefined;
  let animation = 0;

  const elementMatrix = () => measureSurface(surface().element(), undefined);

  const toLocal = (client: Point) => screenToSurface(client, elementMatrix());

  const rendered = (): View => {
    const { zoom = 1, pan = { x: 0, y: 0 } } = options().viewport;
    return { zoom, pan: { ...pan } };
  };

  const current = (): View =>
    pending?.rendered === options().viewport ? pending.viewport : rendered();

  const contentUnder = (client: Point) => screenToSurface(toLocal(client), fromViewport(current()));

  const withinBounds = (viewport: View): View => {
    const { bounds } = options();
    const element = surface().element();
    if (!bounds || !element) return viewport;
    const { scroll, size } = visiblePartOf(element);
    const { zoom, pan } = viewport;
    const unscrolled = { zoom, pan: { x: pan.x - scroll.x, y: pan.y - scroll.y } };
    const clamped = clampViewport(unscrolled, size, bounds).pan;
    return { zoom, pan: { x: clamped.x + scroll.x, y: clamped.y + scroll.y } };
  };

  const forgetPending = () => {
    clearTimeout(forgetting);
    pending = null;
  };

  const change = (requested: View) => {
    const next = withinBounds(requested);
    const { viewport, onChange } = options();
    const { zoom, pan } = current();
    if (next.zoom === zoom && next.pan.x === pan.x && next.pan.y === pan.y) return;
    if (pending?.rendered !== viewport) {
      clearTimeout(forgetting);
      forgetting = setTimeout(forgetPending, PENDING_MS);
    }
    pending = { rendered: viewport, viewport: next };
    onChange({ zoom: next.zoom, pan: { ...next.pan } });
  };

  const stopAnimation = () => {
    if (animation) view().cancelAnimationFrame(animation);
    animation = 0;
  };

  const animate = (duration: number, viewportAt: (elapsed: number, from: View) => View) => {
    const start = (startedAt: number) => {
      const from = current();
      let expected = [rendered()];
      const isExpected = () => {
        const latest = rendered();
        const answered = expected.findIndex(viewport => isNear(viewport, latest));
        expected = expected.slice(Math.max(answered, 0));
        return answered >= 0;
      };
      const step = (now: number) => {
        if (!isExpected()) return stopAnimation();
        const elapsed = Math.min(now - startedAt, duration);
        animation = elapsed < duration ? onNextFrame(view(), step, batch) : 0;
        const next = withinBounds(viewportAt(elapsed, from));
        expected.push(next);
        change(next);
        queueMicrotask(() => {
          if (!isExpected()) expected = [rendered()];
        });
      };
      step(startedAt);
    };
    animation = onNextFrame(view(), start, batch);
  };

  const changeOver = (duration: number, requested: View) => {
    stopAnimation();
    if (duration <= 0 || prefersReducedMotion()) return change(requested);
    const to = withinBounds(requested);
    animate(duration, (elapsed, from) =>
      interpolateViewport(from, to, 1 - (1 - elapsed / duration) ** 3)
    );
  };

  const glideOn = (samples: readonly PointSample[]) => {
    const glide = planGlide(samples, elementMatrix(), options().inertia);
    if (!glide) return;
    animate(glide.duration, (elapsed, { zoom, pan }) => {
      const { x, y } = glideOffset(glide, elapsed);
      return { zoom, pan: { x: pan.x + x, y: pan.y + y } };
    });
  };

  const panBy = (screenDelta: Point) => {
    stopAnimation();
    const { zoom, pan } = current();
    const delta = screenDeltaToSurface(screenDelta, elementMatrix());
    change({ zoom, pan: { x: pan.x + delta.x, y: pan.y + delta.y } });
  };

  const visibleCenter = (): Point => {
    const element = surface().element();
    if (!element) return { x: 0, y: 0 };
    const { scroll, size } = visiblePartOf(element);
    return { x: scroll.x + size.width / 2, y: scroll.y + size.height / 2 };
  };

  const zoomTo: ViewportStore['zoomTo'] = (zoom, point, { duration = 0 } = {}) => {
    const anchor = point ? toLocal(point) : visibleCenter();
    changeOver(duration, zoomAround(current(), clampZoom(zoom, options()), anchor));
  };

  const fit: ViewportStore['fit'] = (target, { duration = 0, ...fitOptions } = {}) => {
    const element = surface().element();
    if (!element) return;
    const { minZoom, maxZoom } = options();
    const { scroll, size } = visiblePartOf(element);
    const next = fitViewport(target, size, { minZoom, maxZoom, ...fitOptions });
    if (!next) return;
    const { zoom, pan } = next;
    changeOver(duration, { zoom, pan: { x: pan.x + scroll.x, y: pan.y + scroll.y } });
  };

  const reveal: ViewportStore['reveal'] = (target, { duration = 0, padding } = {}) => {
    const element = surface().element();
    if (!element) return;
    const { scroll, size } = visiblePartOf(element);
    const { zoom, pan } = current();
    const unscrolled = { zoom, pan: { x: pan.x - scroll.x, y: pan.y - scroll.y } };
    const next = revealViewport(unscrolled, size, target, { padding }).pan;
    changeOver(duration, { zoom, pan: { x: next.x + scroll.x, y: next.y + scroll.y } });
  };

  return {
    current,
    toLocal,
    contentUnder,
    change,
    panBy,
    zoomTo,
    fit,
    reveal,
    glideOn,
    stopAnimation,
    cancel: () => {
      stopAnimation();
      forgetPending();
    },
  };
}
