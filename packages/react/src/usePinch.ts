'use client';
import type { Constraints, Frame, Guide, PointPair, Snapper, Transaction } from 'frameable-core';
import { IDLE_PINCH, createPinchController } from 'frameable-interactions';
import type { SurfaceHandle } from 'frameable-interactions';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CSSProperties, PointerEvent, RefObject } from 'react';
import { flushSync } from 'react-dom';
import { useSurface } from './Surface';
import { useLatest } from './useLatest';
import { mergeProps } from './mergeProps';
import type { MergedProps, NoProps, UserProps } from './mergeProps';

export type PinchController = { cancel: () => void; transaction?: Transaction | null };

export type UsePinchOptions = {
  frame: Frame;
  onChange: (frame: Frame) => void;
  onTransaction?: ((transaction: Transaction) => void) | undefined;
  constraints?: Constraints | undefined;
  snap?: Snapper | readonly Snapper[] | undefined;
  snapThreshold?: number | undefined;
  rotationThreshold?: number | undefined;
  canStart?: ((fingers: PointPair) => boolean) | undefined;
  disabled?: boolean | undefined;
  controller?: PinchController | readonly PinchController[] | undefined;
  surface?: RefObject<SurfaceHandle | null> | undefined;
};

export type PinchProps = {
  onPointerDownCapture: (event: PointerEvent<Element>) => void;
  onPointerMoveCapture: (event: PointerEvent<Element>) => void;
  onPointerUpCapture: (event: PointerEvent<Element>) => void;
  onPointerCancelCapture: (event: PointerEvent<Element>) => void;
  style: CSSProperties;
};

export type UsePinchResult = {
  isActive: boolean;
  guides: Guide[];
  cancel: () => void;
  getPinchProps: <P extends object = NoProps>(
    userProps?: P & UserProps
  ) => MergedProps<P, PinchProps>;
};

export function usePinch(options: UsePinchOptions): UsePinchResult {
  const contextSurface = useSurface();
  const latest = useLatest(options);
  const [{ isActive, guides }, setState] = useState(IDLE_PINCH);
  const [controller] = useState(() =>
    createPinchController({
      options: () => ({
        ...latest.current,
        controllers: [latest.current.controller ?? []].flat(),
      }),
      surface: () => latest.current.surface?.current ?? contextSurface,
      setState,
      batch: flushSync,
    })
  );
  const { cancel } = controller;

  const disabled = Boolean(options.disabled);
  useEffect(() => cancel, [disabled, cancel]);

  const getPinchProps = useCallback(
    <P extends object = NoProps>(userProps?: P & UserProps) =>
      mergeProps<P, PinchProps>(userProps, {
        onPointerDownCapture: controller.pointerDownCapture,
        onPointerMoveCapture: controller.pointerMoveCapture,
        onPointerUpCapture: controller.pointerUpCapture,
        onPointerCancelCapture: controller.pointerCancelCapture,
        style: { touchAction: 'none' },
      }),
    [controller]
  );

  return useMemo(
    () => ({ isActive, guides, cancel, getPinchProps }),
    [isActive, guides, cancel, getPinchProps]
  );
}
