'use client';
import { warpedCorners } from 'frameable-core';
import type { Corner, Frame, Quad, Warp } from 'frameable-core';
import { CORNER_LABELS, createWarpController } from 'frameable-interactions';
import type { KeyboardSteps, SurfaceHandle, WarpTransaction } from 'frameable-interactions';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent, RefObject } from 'react';
import { flushSync } from 'react-dom';
import { useSurface } from './Surface';
import { useLatest } from './useLatest';
import { mergeProps } from './mergeProps';
import type { MergedProps, NoProps, UserProps } from './mergeProps';

export type { WarpTransaction } from 'frameable-interactions';

export type UseWarpOptions = {
  frame: Frame;
  warp?: Warp | undefined;
  onChange: (warp: Warp) => void;
  onTransaction?: ((transaction: WarpTransaction) => void) | undefined;
  dragThreshold?: number | undefined;
  disabled?: boolean | undefined;
  keyboardSteps?: Pick<KeyboardSteps, 'distance' | 'largeDistance'> | undefined;
  surface?: RefObject<SurfaceHandle | null> | undefined;
};

export type CornerProps = {
  tabIndex: number;
  role: string;
  'aria-label': string;
  'aria-roledescription': string;
  'aria-keyshortcuts': string;
  'aria-disabled'?: true;
  onPointerDown: (event: PointerEvent<Element>) => void;
  onKeyDown: (event: KeyboardEvent<Element>) => void;
  style: CSSProperties;
  'data-frameable': 'warp';
  'data-frameable-corner': Corner;
};

export type UseWarpResult = {
  corners: Quad;
  isActive: boolean;
  transaction: WarpTransaction | null;
  transform: (changes: Warp) => void;
  reset: () => void;
  cancel: () => void;
  getCornerProps: <P extends object = NoProps>(
    corner: Corner,
    userProps?: P & UserProps
  ) => MergedProps<P, CornerProps>;
};

export function useWarp(options: UseWarpOptions): UseWarpResult {
  const contextSurface = useSurface();
  const latest = useLatest(options);
  const [transaction, setTransaction] = useState<WarpTransaction | null>(null);
  const [controller] = useState(() =>
    createWarpController({
      options: () => latest.current,
      surface: () => latest.current.surface?.current ?? contextSurface,
      setState: setTransaction,
      batch: flushSync,
    })
  );
  const { transform, reset, cancel } = controller;

  const disabled = Boolean(options.disabled);
  useEffect(() => cancel, [disabled, cancel]);

  const { frame, warp } = options;
  const corners = useMemo(() => warpedCorners(frame, warp), [frame, warp]);

  const getCornerProps = useCallback(
    <P extends object = NoProps>(corner: Corner, userProps?: P & UserProps) =>
      mergeProps<P, CornerProps>(userProps, {
        tabIndex: 0,
        role: 'group',
        'aria-label': CORNER_LABELS[corner],
        'aria-roledescription': 'movable corner',
        'aria-keyshortcuts': 'ArrowUp ArrowDown ArrowLeft ArrowRight',
        ...(disabled ? { 'aria-disabled': true as const } : {}),
        onPointerDown: event => controller.pointerDown(corner, event),
        onKeyDown: event => controller.keyDown(corner, event),
        style: disabled ? {} : { touchAction: 'none' },
        'data-frameable': 'warp',
        'data-frameable-corner': corner,
      }),
    [controller, disabled]
  );

  return useMemo(
    () => ({
      corners,
      isActive: transaction !== null,
      transaction,
      transform,
      reset,
      cancel,
      getCornerProps,
    }),
    [corners, transaction, transform, reset, cancel, getCornerProps]
  );
}
