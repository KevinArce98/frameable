'use client';
import { fromViewport, identity, multiply, translation } from 'frameable-core';
import type { Matrix, Viewport } from 'frameable-core';
import { createContext, forwardRef, useContext, useImperativeHandle, useMemo, useRef } from 'react';
import type { CSSProperties, HTMLAttributes, ReactNode, Ref } from 'react';
import { accumulatedLinearTransform } from './linearTransform';
import { useLatest } from './useLatest';

export type SurfaceHandle = {
  getMatrix(): Matrix;
  element(): HTMLElement | null;
};

const SurfaceContext = createContext<SurfaceHandle | null>(null);

const fallback: SurfaceHandle = {
  getMatrix: () => identity,
  element: () => null,
};

export function useSurface(): SurfaceHandle {
  return useContext(SurfaceContext) ?? fallback;
}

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

export type SurfaceProps = HTMLAttributes<HTMLDivElement> & {
  viewport?: Viewport;
  children?: ReactNode;
  style?: CSSProperties;
};

export const Surface = forwardRef(function Surface(
  { viewport, children, style, ...rest }: SurfaceProps,
  ref: Ref<SurfaceHandle>
) {
  const element = useRef<HTMLDivElement>(null);
  const latestViewport = useLatest(viewport);

  const handle = useMemo<SurfaceHandle>(
    () => ({
      getMatrix: () => measureSurface(element.current, latestViewport.current),
      element: () => element.current,
    }),
    [latestViewport]
  );

  useImperativeHandle(ref, () => handle, [handle]);

  return (
    <SurfaceContext.Provider value={handle}>
      <div ref={element} style={{ position: 'relative', ...style }} {...rest}>
        {children}
      </div>
    </SurfaceContext.Provider>
  );
});
