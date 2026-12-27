'use client';
import type { FitOptions, Frame, RevealOptions, Viewport, ZoomLimits } from 'frameable-core';
import { createViewportController, onSurfaceMount, panStateFor } from 'frameable-interactions';
import type {
  AnimationOptions,
  AutoPan,
  Inertia,
  PanOnDrag,
  PanState,
  SurfaceHandle,
  WheelMode,
  ZoomToOptions,
} from 'frameable-interactions';
import { useEffect, useMemo, useState } from 'react';
import type { RefObject } from 'react';
import { flushSync } from 'react-dom';
import { useSurface } from './Surface';
import { useLatest } from './useLatest';

export type {
  AnimationOptions,
  AutoPan,
  PanOnDrag,
  PanState,
  WheelMode,
  ZoomToOptions,
} from 'frameable-interactions';

export type UseViewportOptions = ZoomLimits & {
  viewport: Viewport;
  onChange: (viewport: Required<Viewport>) => void;
  autoPan?: AutoPan | undefined;
  bounds?: Frame | undefined;
  touch?: boolean | undefined;
  wheel?: WheelMode | undefined;
  panOnDrag?: PanOnDrag | undefined;
  shortcuts?: boolean | undefined;
  inertia?: Inertia | undefined;
  disabled?: boolean | undefined;
  surface?: RefObject<SurfaceHandle | null> | undefined;
};

export type UseViewportResult = {
  panState: PanState;
  zoomTo: (zoom: number, options?: ZoomToOptions) => void;
  fit: (target: Frame | readonly Frame[], options?: FitOptions & AnimationOptions) => void;
  reveal: (target: Frame | readonly Frame[], options?: RevealOptions & AnimationOptions) => void;
  cancel: () => void;
};

export function useViewport(options: UseViewportOptions): UseViewportResult {
  const contextSurface = useSurface();
  const latest = useLatest(options);
  const [reported, setReported] = useState<PanState>('idle');
  const panState = panStateFor(reported, options);
  const [controller] = useState(() =>
    createViewportController({
      options: () => latest.current,
      surface: () => latest.current.surface?.current ?? contextSurface,
      setState: setReported,
      batch: flushSync,
    })
  );
  const { connect, disconnect, zoomTo, fit, reveal, cancel } = controller;

  useEffect(() => connect());
  useEffect(() => onSurfaceMount(connect), [connect]);
  useEffect(() => disconnect, [disconnect]);

  const disabled = Boolean(options.disabled);
  useEffect(() => cancel, [disabled, cancel]);

  return useMemo(
    () => ({ panState, zoomTo, fit, reveal, cancel }),
    [panState, zoomTo, fit, reveal, cancel]
  );
}
