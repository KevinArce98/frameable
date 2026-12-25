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
import { IDLE_FRAME, allowedOperations, createFrameController } from 'frameable-interactions';
import type { Inertia, KeyboardSteps, SurfaceHandle } from 'frameable-interactions';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CSSProperties, FocusEvent, KeyboardEvent, PointerEvent, RefObject } from 'react';
import { useSurface } from './Surface';
import { useLatest } from './useLatest';

export type { KeyboardSteps } from 'frameable-interactions';

export type UseFrameOptions = {
  frame: Frame;
  onChange: (frame: Frame) => void;
  onTransaction?: (transaction: Transaction) => void;
  constraints?: Constraints;
  snap?: Snapper | Snapper[];
  snapThreshold?: number;
  dragThreshold?: number;
  disabled?: boolean;
  interactiveSelector?: string | false;
  modifiers?: boolean;
  keyboardSteps?: KeyboardSteps;
  onDuplicate?: (transaction: Transaction) => void;
  inertia?: Inertia;
  label?: string;
  surface?: RefObject<SurfaceHandle | null>;
};

export type PointerProps = {
  onPointerDown: (event: PointerEvent<Element>) => void;
  onPointerMove: (event: PointerEvent<Element>) => void;
  onPointerUp: (event: PointerEvent<Element>) => void;
  onPointerCancel: (event: PointerEvent<Element>) => void;
  style: CSSProperties;
  'data-frameable': Operation;
  'data-frameable-handle'?: Handle;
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
  transform: (changes: Partial<Frame>) => void;
  cancel: () => void;
  getDragProps: () => PointerProps;
  getHandleProps: (handle: Handle) => PointerProps;
  getRotateProps: () => PointerProps;
  getSkewProps: (handle: SkewHandle) => PointerProps;
  getKeyboardProps: () => KeyboardProps;
};

export type FrameController = Omit<UseFrameResult, 'frame'> & { frame: Frame | null };

export function useFrame(options: UseFrameOptions): UseFrameResult {
  const contextSurface = useSurface();
  const latest = useLatest(options);
  const [{ transaction, guides }, setState] = useState(IDLE_FRAME);
  const [controller] = useState(() =>
    createFrameController({
      options: () => latest.current,
      surface: () => latest.current.surface?.current ?? contextSurface,
      setState,
    })
  );
  const { transform, cancel } = controller;

  const disabled = Boolean(options.disabled);
  useEffect(() => cancel, [disabled, cancel]);

  const pointerGetters = useMemo(() => {
    const { pointerDown, pointerMove, pointerUp, pointerCancel } = controller;
    const pointerProps = (kind: Operation, handle?: Handle): PointerProps => ({
      onPointerDown: event => pointerDown(kind, event, handle),
      onPointerMove: pointerMove,
      onPointerUp: pointerUp,
      onPointerCancel: pointerCancel,
      style: disabled ? {} : { touchAction: 'none' },
      'data-frameable': kind,
      ...(handle ? { 'data-frameable-handle': handle } : {}),
    });
    return {
      getDragProps: () => pointerProps('move'),
      getHandleProps: (handle: Handle) => pointerProps('resize', handle),
      getRotateProps: () => pointerProps('rotate'),
      getSkewProps: (handle: SkewHandle) => pointerProps('skew', handle),
    };
  }, [controller, disabled]);

  const { frame, label } = options;
  const getKeyboardProps = useCallback(
    (): KeyboardProps => ({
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

  const operationsKey = options.constraints?.operations?.join();
  const operations = useMemo(() => allowedOperations(operationsKey), [operationsKey]);

  return useMemo(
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
}
