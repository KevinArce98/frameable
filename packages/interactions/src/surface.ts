import { fromViewport, identity, multiply } from 'frameable-core';
import { translation } from 'frameable-core/internal';
import type { Matrix, Viewport } from 'frameable-core';
import type { Batch } from './batch';
import { composedAncestors, composedParent, viewOf } from './dom';
import type { AutoPan } from './edgePan';
import { accumulatedLinearTransform } from './linearTransform';
import { shared } from './shared';

export type SurfaceHandle = {
  getMatrix(): Matrix;
  element(): HTMLElement | null;
  invalidate(): void;
  subscribe(listener: () => void): () => void;
  autoScrolls?(): AutoPan;
};

export type Host<Options, State> = {
  options: () => Options;
  surface: () => SurfaceHandle;
  setState: (state: State) => void;
  batch?: Batch | undefined;
};

export const screenSurface: SurfaceHandle = {
  getMatrix: () => identity,
  element: () => null,
  invalidate: () => undefined,
  subscribe: () => () => undefined,
  autoScrolls: () => false,
};

const LAYOUT_ROUNDING = 0.5;

function ratio(measured: number, predicted: number): number {
  return (predicted && measured / predicted) || 1;
}

function scaleOf(measured: number, layoutLength: number, transformed: number): number {
  const difference = Math.abs(measured - transformed * layoutLength);
  const isRounded = transformed > 0 && difference <= LAYOUT_ROUNDING * transformed;
  return isRounded ? transformed : ratio(measured, layoutLength);
}

function borderBoxMatrix(element: HTMLElement): Matrix {
  const rect = element.getBoundingClientRect();
  const { offsetWidth: width = element.clientWidth, offsetHeight: height = element.clientHeight } =
    element;
  const { a, b, c, d } = accumulatedLinearTransform(element);
  const isAxisAligned = !b && !c && a > 0 && d > 0;
  if (isAxisAligned || !(a * d - b * c)) {
    return {
      a: scaleOf(rect.width, width, a),
      b: 0,
      c: 0,
      d: scaleOf(rect.height, height, d),
      e: rect.left,
      f: rect.top,
    };
  }
  const [across, down] = [Math.abs(a) + Math.abs(b), Math.abs(c) + Math.abs(d)];
  const measured = rect.width + rect.height;
  const predicted = across * width + down * height;
  const isRounded = Math.abs(measured - predicted) <= LAYOUT_ROUNDING * (across + down);
  const zoom = isRounded ? 1 : ratio(measured, predicted);
  const toRectCenter = translation(rect.left + rect.width / 2, rect.top + rect.height / 2);
  const zoomed = { a: a * zoom, b: b * zoom, c: c * zoom, d: d * zoom, e: 0, f: 0 };
  return multiply(multiply(toRectCenter, zoomed), translation(-width / 2, -height / 2));
}

export function measureSurface(
  element: HTMLElement | null,
  viewport: Viewport | undefined
): Matrix {
  const content = fromViewport(viewport ?? {});
  if (!element) return content;
  const { clientLeft, clientTop, scrollLeft, scrollTop } = element;
  const paddingBox = translation(clientLeft - scrollLeft, clientTop - scrollTop);
  return multiply(multiply(borderBoxMatrix(element), paddingBox), content);
}

function watchLayout(element: () => HTMLElement | null, listener: () => void): () => void {
  const view = viewOf(element());
  const ancestors = composedAncestors(element());
  const roots = new Set(ancestors.map(node => node.getRootNode()));
  const listeners = new AbortController();
  const { signal } = listeners;
  const onScroll = ({ target }: Event) => {
    const isAround =
      target === view.document || composedAncestors(element()).includes(target as Element);
    if (isAround) listener();
  };
  for (const root of [view, ...roots])
    if (root === view || root !== view.document)
      root.addEventListener('scroll', onScroll, { capture: true, signal });
  view.addEventListener('resize', () => listener(), { signal });
  return () => listeners.abort();
}

const surfaces = shared('surfaces', () => new WeakMap<Element, SurfaceHandle>());
const mountListeners = shared('mounts', () => new Set<() => void>());

export function announceSurface(surface: SurfaceHandle): () => void {
  const element = surface.element();
  if (element) surfaces.set(element, surface);
  for (const listener of [...mountListeners]) listener();
  return () => {
    if (element) surfaces.delete(element);
  };
}

export function onSurfaceMount(listener: () => void): () => void {
  mountListeners.add(listener);
  return () => mountListeners.delete(listener);
}

export function surfaceFor(provided: SurfaceHandle, pressed: Element): SurfaceHandle {
  if (provided !== screenSurface) return provided;
  const around = composedAncestors(pressed).find(node => surfaces.has(node));
  return (around && surfaces.get(around)) ?? provided;
}

export function surfaceHolding(provided: SurfaceHandle, element: Element): SurfaceHandle {
  const parent = composedParent(element);
  return parent ? surfaceFor(provided, parent) : provided;
}

export function createSurface({
  element,
  viewport,
  autoScroll,
  parent,
}: {
  element: () => HTMLElement | null;
  viewport: () => Viewport | undefined;
  autoScroll?: () => AutoPan | undefined;
  parent?: () => SurfaceHandle;
}): SurfaceHandle {
  const listeners = new Set<() => void>();
  return {
    getMatrix: () => measureSurface(element(), viewport()),
    element,
    invalidate: () => listeners.forEach(listener => listener()),
    subscribe: listener => {
      const notify = () => listener();
      const unwatch = watchLayout(element, notify);
      const unsubscribe = parent?.().subscribe(notify);
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
        unsubscribe?.();
        unwatch();
      };
    },
    autoScrolls: () => autoScroll?.() ?? true,
  };
}
