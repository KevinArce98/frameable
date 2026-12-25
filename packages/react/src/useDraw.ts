'use client';
import type { Frame, Guide, Snapper } from 'frameable-core';
import { IDLE_DRAW, createDrawController } from 'frameable-interactions';
import type { DrawConstraints, SurfaceHandle } from 'frameable-interactions';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CSSProperties, PointerEvent, RefObject } from 'react';
import { useSurface } from './Surface';
import { compose } from './compose';
import { useLatest } from './useLatest';

export type { DrawConstraints } from 'frameable-interactions';

export type UseDrawOptions = {
  onDraw: (frame: Frame) => void;
  constraints?: DrawConstraints;
  snap?: Snapper | Snapper[];
  snapThreshold?: number;
  dragThreshold?: number;
  modifiers?: boolean;
  disabled?: boolean;
  interactiveSelector?: string | false;
  surface?: RefObject<SurfaceHandle | null>;
};

export type DrawProps = {
  onPointerDownCapture: (event: PointerEvent<Element>) => void;
  onPointerMove: (event: PointerEvent<Element>) => void;
  onPointerUp: (event: PointerEvent<Element>) => void;
  onPointerCancel: (event: PointerEvent<Element>) => void;
  style: CSSProperties;
};

export type UseDrawResult = {
  frame: Frame | null;
  guides: Guide[];
  cancel: () => void;
  getDrawProps: <P extends Partial<DrawProps>>(
    userProps?: P
  ) => Omit<P, keyof DrawProps> & DrawProps;
};

export function useDraw(options: UseDrawOptions): UseDrawResult {
  const contextSurface = useSurface();
  const latest = useLatest(options);
  const [{ frame, guides }, setState] = useState(IDLE_DRAW);
  const [controller] = useState(() =>
    createDrawController({
      options: () => latest.current,
      surface: () => latest.current.surface?.current ?? contextSurface,
      setState,
    })
  );
  const { cancel } = controller;

  const disabled = Boolean(options.disabled);
  useEffect(() => cancel, [disabled, cancel]);

  const getDrawProps = useCallback(
    <P extends Partial<DrawProps>>(userProps?: P) => {
      const { onPointerDownCapture, onPointerMove, onPointerUp, onPointerCancel, style, ...rest } =
        (userProps ?? {}) as Partial<DrawProps>;
      return {
        ...rest,
        onPointerDownCapture: compose(onPointerDownCapture, controller.pointerDownCapture),
        onPointerMove: compose(onPointerMove, controller.pointerMove),
        onPointerUp: compose(onPointerUp, controller.pointerUp),
        onPointerCancel: compose(onPointerCancel, controller.pointerCancel),
        style: { ...style, touchAction: 'none' },
      } as Omit<P, keyof DrawProps> & DrawProps;
    },
    [controller]
  );

  return useMemo(
    () => ({ frame, guides, cancel, getDrawProps }),
    [frame, guides, cancel, getDrawProps]
  );
}
