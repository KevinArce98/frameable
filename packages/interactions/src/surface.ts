import { fromViewport, identity, multiply } from 'frameable-core';
import { translation } from 'frameable-core/internal';
import type { Matrix, Viewport } from 'frameable-core';
import type { Batch } from './batch';
import { viewOf } from './dom';
import { accumulatedLinearTransform } from './linearTransform';

export type SurfaceHandle = {
  getMatrix(): Matrix;
  element(): HTMLElement | null;
  invalidate(): void;
  subscribe(listener: () => void): () => void;
  autoScrolls?(): boolean;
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

function ratio(measured: number, predicted: number): number {
  return (predicted && measured / predicted) || 1;
}

function borderBoxMatrix(element: HTMLElement): Matrix {
  const rect = element.getBoundingClientRect();
  const { offsetWidth: width = element.clientWidth, offsetHeight: height = element.clientHeight } =
    element;
  const { a, b, c, d } = accumulatedLinearTransform(element);
  const isAxisAligned = !b && !c && a > 0 && d > 0;
  if (isAxisAligned || !(a * d - b * c)) {
    return {
      a: ratio(rect.width, width),
      b: 0,
      c: 0,
      d: ratio(rect.height, height),
      e: rect.left,
      f: rect.top,
    };
  }
  const zoom = ratio(
    rect.width + rect.height,
    (Math.abs(a) + Math.abs(b)) * width + (Math.abs(c) + Math.abs(d)) * height
  );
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
  const onScroll = ({ target }: Event) => {
    const current = element();
    if (current && (target as Partial<Node> | null)?.contains?.(current)) listener();
  };
  const onResize = () => listener();
  view.addEventListener('scroll', onScroll, true);
  view.addEventListener('resize', onResize);
  return () => {
    view.removeEventListener('scroll', onScroll, true);
    view.removeEventListener('resize', onResize);
  };
}

export function createSurface({
  element,
  viewport,
  autoScroll,
}: {
  element: () => HTMLElement | null;
  viewport: () => Viewport | undefined;
  autoScroll?: () => boolean | undefined;
}): SurfaceHandle {
  const listeners = new Set<() => void>();
  return {
    getMatrix: () => measureSurface(element(), viewport()),
    element,
    invalidate: () => listeners.forEach(listener => listener()),
    subscribe: listener => {
      const notify = () => listener();
      const unwatch = watchLayout(element, notify);
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
        unwatch();
      };
    },
    autoScrolls: () => autoScroll?.() ?? true,
  };
}
