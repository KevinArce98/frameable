'use client';
import type { FitOptions, Frame, Point, Viewport, ZoomLimits } from 'frameable-core';
import { createViewportController } from 'frameable-interactions';
import type { AnimationOptions, AutoPan, PanState, SurfaceHandle } from 'frameable-interactions';
import { useEffect, useMemo, useState } from 'react';
import type { RefObject } from 'react';
import { flushSync } from 'react-dom';
import { useSurface } from './Surface';
import { useLatest } from './useLatest';

export type { AnimationOptions, AutoPan, PanState } from 'frameable-interactions';

export type UseViewportOptions = ZoomLimits & {
  viewport: Viewport;
  onChange: (viewport: Required<Viewport>) => void;
  autoPan?: AutoPan;
  bounds?: Frame;
  touch?: boolean;
  shortcuts?: boolean;
  disabled?: boolean;
  surface?: RefObject<SurfaceHandle | null>;
};

export type UseViewportResult = {
  panState: PanState;
  zoomTo: (zoom: number, point?: Point, options?: AnimationOptions) => void;
  fit: (target: Frame | readonly Frame[], options?: FitOptions & AnimationOptions) => void;
  cancel: () => void;
};

export function useViewport(options: UseViewportOptions): UseViewportResult {
  const contextSurface = useSurface();
  const latest = useLatest(options);
  const [panState, setPanState] = useState<PanState>('idle');
  const [controller] = useState(() =>
    createViewportController({
      options: () => latest.current,
      surface: () => latest.current.surface?.current ?? contextSurface,
      setState: setPanState,
      batch: flushSync,
    })
  );
  const { connect, disconnect, zoomTo, fit, cancel } = controller;

  useEffect(() => connect());
  useEffect(() => disconnect, [disconnect]);

  const disabled = Boolean(options.disabled);
  useEffect(() => cancel, [disabled, cancel]);

  return useMemo(() => ({ panState, zoomTo, fit, cancel }), [panState, zoomTo, fit, cancel]);
}
