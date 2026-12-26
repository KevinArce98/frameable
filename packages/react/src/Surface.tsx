'use client';
import type { Viewport } from 'frameable-core';
import { announceSurface, createSurface, screenSurface } from 'frameable-interactions';
import type { AutoPan, SurfaceHandle } from 'frameable-interactions';
import {
  createContext,
  forwardRef,
  useContext,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import type { CSSProperties, HTMLAttributes, ReactNode, Ref, RefObject } from 'react';
import { useLatest } from './useLatest';

export { measureSurface } from 'frameable-interactions';
export type { SurfaceHandle } from 'frameable-interactions';

const SurfaceContext = createContext<SurfaceHandle>(screenSurface);

export function useSurface(): SurfaceHandle {
  return useContext(SurfaceContext);
}

export type SurfaceProps = HTMLAttributes<HTMLDivElement> & {
  viewport?: Viewport | undefined;
  autoScroll?: AutoPan | undefined;
  children?: ReactNode | undefined;
  style?: CSSProperties | undefined;
};

function useMeasuredSurface(
  element: RefObject<HTMLElement | null>,
  viewport: Viewport | undefined,
  autoScroll: AutoPan
): SurfaceHandle {
  const parent = useSurface();
  const latest = useLatest({ viewport, autoScroll, parent });
  const [handle] = useState(() =>
    createSurface({
      element: () => element.current,
      viewport: () => latest.current.viewport,
      autoScroll: () => latest.current.autoScroll,
      parent: () => latest.current.parent,
    })
  );
  const { zoom, pan } = viewport ?? {};
  useEffect(() => announceSurface(handle), [handle]);
  useEffect(() => handle.invalidate(), [handle, zoom, pan?.x, pan?.y]);
  return handle;
}

export const Surface = forwardRef(function Surface(
  { viewport, autoScroll = true, children, style, ...rest }: SurfaceProps,
  ref: Ref<SurfaceHandle>
) {
  const element = useRef<HTMLDivElement>(null);
  const handle = useMeasuredSurface(element, viewport, autoScroll);
  useImperativeHandle(ref, () => handle, [handle]);

  return (
    <SurfaceContext.Provider value={handle}>
      <div ref={element} style={{ position: 'relative', ...style }} {...rest}>
        {children}
      </div>
    </SurfaceContext.Provider>
  );
});
