'use client';
import type { Frame, Guide, Snapper } from 'frameable-core';
import { IDLE_DRAW, createDrawController } from 'frameable-interactions';
import type { DrawConstraints, SurfaceHandle } from 'frameable-interactions';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CSSProperties, PointerEvent, RefObject } from 'react';
import { flushSync } from 'react-dom';
import { useSurface } from './Surface';
import { useLatest } from './useLatest';
import { mergeProps } from './mergeProps';
import type { MergedProps, NoProps, UserProps } from './mergeProps';

export type { DrawConstraints } from 'frameable-interactions';

export type UseDrawOptions = {
  onDraw: (frame: Frame) => void;
  constraints?: DrawConstraints | undefined;
  defaultSize?: { width: number; height: number } | undefined;
  sizeThreshold?: number | undefined;
  snap?: Snapper | readonly Snapper[] | undefined;
  snapThreshold?: number | undefined;
  dragThreshold?: number | undefined;
  modifiers?: boolean | undefined;
  disabled?: boolean | undefined;
  interactiveSelector?: string | false | undefined;
  surface?: RefObject<SurfaceHandle | null> | undefined;
};

export type DrawProps = {
  onPointerDownCapture: (event: PointerEvent<Element>) => void;
  onPointerMove: (event: PointerEvent<Element>) => void;
  onPointerUp: (event: PointerEvent<Element>) => void;
  onPointerCancel: (event: PointerEvent<Element>) => void;
  style: CSSProperties;
};

export type UseDrawResult = {
  isActive: boolean;
  frame: Frame | null;
  guides: Guide[];
  cancel: () => void;
  getDrawProps: <P extends object = NoProps>(
    userProps?: P & UserProps
  ) => MergedProps<P, DrawProps>;
};

export function useDraw(options: UseDrawOptions): UseDrawResult {
  const contextSurface = useSurface();
  const latest = useLatest(options);
  const [{ isActive, frame, guides }, setState] = useState(IDLE_DRAW);
  const [controller] = useState(() =>
    createDrawController({
      options: () => latest.current,
      surface: () => latest.current.surface?.current ?? contextSurface,
      setState,
      batch: flushSync,
    })
  );
  const { cancel } = controller;

  const disabled = Boolean(options.disabled);
  useEffect(() => cancel, [disabled, cancel]);

  const getDrawProps = useCallback(
    <P extends object = NoProps>(userProps?: P & UserProps) =>
      mergeProps<P, DrawProps>(userProps, {
        onPointerDownCapture: controller.pointerDownCapture,
        onPointerMove: controller.pointerMove,
        onPointerUp: controller.pointerUp,
        onPointerCancel: controller.pointerCancel,
        style: { touchAction: 'none' },
      }),
    [controller]
  );

  return useMemo(
    () => ({ isActive, frame, guides, cancel, getDrawProps }),
    [isActive, frame, guides, cancel, getDrawProps]
  );
}
