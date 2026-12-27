'use client';
import type {
  Constraints,
  Frame,
  Guide,
  Handle,
  Operation,
  SkewHandle,
  Snapper,
  Transaction,
} from 'frameable-core';
import {
  IDLE_FRAME,
  allowedOperations,
  createFrameController,
  touchStyle,
} from 'frameable-interactions';
import type { Inertia, KeyboardSteps, SurfaceHandle, Transform } from 'frameable-interactions';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CSSProperties, FocusEvent, KeyboardEvent, PointerEvent, RefObject } from 'react';
import { flushSync } from 'react-dom';
import { useSurface } from './Surface';
import { useLatest } from './useLatest';
import { useStable } from './useStable';
import { mergeProps } from './mergeProps';
import type { MergedProps, NoProps, UserProps } from './mergeProps';

export type { KeyboardSteps, TransformOptions } from 'frameable-interactions';

export type UseFrameOptions = {
  frame: Frame;
  onChange: (frame: Frame) => void;
  onTransaction?: ((transaction: Transaction) => void) | undefined;
  constraints?: Constraints | undefined;
  snap?: Snapper | readonly Snapper[] | undefined;
  snapThreshold?: number | undefined;
  dragThreshold?: number | undefined;
  pressDelay?: number | undefined;
  disabled?: boolean | undefined;
  interactiveSelector?: string | false | undefined;
  modifiers?: boolean | undefined;
  keyboardSteps?: KeyboardSteps | undefined;
  onDuplicate?: ((transaction: Transaction) => void) | undefined;
  inertia?: Inertia | undefined;
  label?: string | undefined;
  surface?: RefObject<SurfaceHandle | null> | undefined;
};

export type PointerProps = {
  onPointerDown: (event: PointerEvent<Element>) => void;
  onPointerMove: (event: PointerEvent<Element>) => void;
  onPointerUp: (event: PointerEvent<Element>) => void;
  onPointerCancel: (event: PointerEvent<Element>) => void;
  style: CSSProperties;
  'data-frameable': Operation;
  'data-frameable-handle'?: Handle;
  'data-frameable-disabled'?: '';
};

export type KeyboardProps = {
  tabIndex: number;
  role: string;
  'aria-label': string;
  'aria-roledescription': string;
  'aria-keyshortcuts': string;
  'aria-disabled'?: true;
  'data-frameable-keys': '';
  onKeyDown: (event: KeyboardEvent<Element>) => void;
  onBlur: (event: FocusEvent<Element>) => void;
};

export type UseFrameResult = {
  frame: Frame;
  isActive: boolean;
  transaction: Transaction | null;
  guides: Guide[];
  operations: readonly Operation[];
  transform: Transform;
  cancel: () => void;
  getDragProps: <P extends object = NoProps>(
    userProps?: P & UserProps
  ) => MergedProps<P, PointerProps>;
  getHandleProps: <P extends object = NoProps>(
    handle: Handle,
    userProps?: P & UserProps
  ) => MergedProps<P, PointerProps>;
  getRotateProps: <P extends object = NoProps>(
    userProps?: P & UserProps
  ) => MergedProps<P, PointerProps>;
  getSkewProps: <P extends object = NoProps>(
    handle: SkewHandle,
    userProps?: P & UserProps
  ) => MergedProps<P, PointerProps>;
  getKeyboardProps: <P extends object = NoProps>(
    userProps?: P & UserProps
  ) => MergedProps<P, KeyboardProps>;
};

export type FrameController = Omit<UseFrameResult, 'frame'> & { frame: Frame | null };

function sameOperations(a: readonly Operation[], b: readonly Operation[]): boolean {
  return a.join() === b.join();
}

export function useFrame(options: UseFrameOptions): UseFrameResult {
  return useInterruptibleFrame(options).result;
}

export function useInterruptibleFrame(options: UseFrameOptions) {
  const contextSurface = useSurface();
  const latest = useLatest(options);
  const [{ transaction, guides }, setState] = useState(IDLE_FRAME);
  const [controller] = useState(() =>
    createFrameController({
      options: () => latest.current,
      surface: () => latest.current.surface?.current ?? contextSurface,
      setState,
      batch: flushSync,
    })
  );
  const { transform, cancel, interrupt } = controller;

  const disabled = Boolean(options.disabled);
  useEffect(() => interrupt, [disabled, interrupt]);

  const { frame, label, pressDelay } = options;
  const pointerGetters = useMemo(() => {
    const { pointerDown, pointerMove, pointerUp, pointerCancel } = controller;
    const pointerProps = (kind: Operation, handle?: Handle): PointerProps => ({
      onPointerDown: event => pointerDown(kind, event, handle),
      onPointerMove: pointerMove,
      onPointerUp: pointerUp,
      onPointerCancel: pointerCancel,
      style: touchStyle({ disabled, pressDelay: kind === 'move' ? pressDelay : 0 }),
      'data-frameable': kind,
      ...(disabled ? { 'data-frameable-disabled': '' as const } : {}),
      ...(handle ? { 'data-frameable-handle': handle } : {}),
    });
    return {
      getDragProps: <P extends object = NoProps>(userProps?: P & UserProps) =>
        mergeProps(userProps, pointerProps('move')),
      getHandleProps: <P extends object = NoProps>(handle: Handle, userProps?: P & UserProps) =>
        mergeProps(userProps, pointerProps('resize', handle)),
      getRotateProps: <P extends object = NoProps>(userProps?: P & UserProps) =>
        mergeProps(userProps, pointerProps('rotate')),
      getSkewProps: <P extends object = NoProps>(handle: SkewHandle, userProps?: P & UserProps) =>
        mergeProps(userProps, pointerProps('skew', handle)),
    };
  }, [controller, disabled, pressDelay]);

  const getKeyboardProps = useCallback(
    <P extends object = NoProps>(userProps?: P & UserProps) =>
      mergeProps<P, KeyboardProps>(userProps, {
        tabIndex: 0,
        role: 'group',
        'aria-label': label ?? 'Frame',
        'aria-roledescription': 'movable frame',
        'aria-keyshortcuts': 'Enter',
        ...(disabled ? { 'aria-disabled': true as const } : {}),
        'data-frameable-keys': '',
        onKeyDown: controller.keyDown,
        onBlur: controller.blur,
      }),
    [controller, label, disabled]
  );

  const operations = useStable(allowedOperations(options.constraints?.operations), sameOperations);

  const result = useMemo<UseFrameResult>(
    () => ({
      frame,
      isActive: transaction !== null,
      transaction,
      guides,
      operations,
      transform,
      cancel,
      ...pointerGetters,
      getKeyboardProps,
    }),
    [frame, transaction, guides, operations, transform, cancel, pointerGetters, getKeyboardProps]
  );
  return { result, interrupt };
}
