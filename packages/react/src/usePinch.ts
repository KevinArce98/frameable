'use client';
import type { Constraints, Frame, Transaction } from 'frameable-core';
import { createPinchController } from 'frameable-interactions';
import type { SurfaceHandle } from 'frameable-interactions';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CSSProperties, PointerEvent, RefObject } from 'react';
import { useSurface } from './Surface';
import { useLatest } from './useLatest';
import { mergeProps } from './mergeProps';
import type { MergedProps, UserProps } from './mergeProps';

export type PinchController = { cancel: () => void; transaction?: Transaction | null };

export type UsePinchOptions = {
  frame: Frame;
  onChange: (frame: Frame) => void;
  onTransaction?: (transaction: Transaction) => void;
  constraints?: Constraints;
  disabled?: boolean;
  controller?: PinchController | readonly PinchController[];
  surface?: RefObject<SurfaceHandle | null>;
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
  cancel: () => void;
  getPinchProps: <P extends UserProps>(userProps?: P) => MergedProps<P, PinchProps>;
};

export function usePinch(options: UsePinchOptions): UsePinchResult {
  const contextSurface = useSurface();
  const latest = useLatest(options);
  const [isActive, setIsActive] = useState(false);
  const [controller] = useState(() =>
    createPinchController({
      options: () => ({
        ...latest.current,
        controllers: [latest.current.controller ?? []].flat(),
      }),
      surface: () => latest.current.surface?.current ?? contextSurface,
      setState: setIsActive,
    })
  );
  const { cancel } = controller;

  const disabled = Boolean(options.disabled);
  useEffect(() => cancel, [disabled, cancel]);

  const getPinchProps = useCallback(
    <P extends UserProps>(userProps?: P) =>
      mergeProps<P, PinchProps>(userProps, {
        onPointerDownCapture: controller.pointerDownCapture,
        onPointerMoveCapture: controller.pointerMoveCapture,
        onPointerUpCapture: controller.pointerUpCapture,
        onPointerCancelCapture: controller.pointerCancelCapture,
        style: { touchAction: 'none' },
      }),
    [controller]
  );

  return useMemo(() => ({ isActive, cancel, getPinchProps }), [isActive, cancel, getPinchProps]);
}
