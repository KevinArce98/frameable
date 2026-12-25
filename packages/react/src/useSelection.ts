'use client';
import type { Frame, SelectionMode, Viewport } from 'frameable-core';
import { createSelectionController } from 'frameable-interactions';
import type { IdOption, SelectionTransaction, SurfaceHandle } from 'frameable-interactions';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent, RefObject } from 'react';
import { useSurface } from './Surface';
import { compose } from './compose';
import { useLatest } from './useLatest';

export type { SelectionTransaction } from 'frameable-interactions';

type SelectionOptionsBase<T> = {
  items: readonly T[];
  selected: readonly string[];
  onChange: (selected: string[]) => void;
  onTransaction?: (transaction: SelectionTransaction) => void;
  getFrame: (item: T) => Frame;
  mode?: SelectionMode;
  disabled?: boolean;
  dragThreshold?: number;
  interactiveSelector?: string | false;
  surface?: RefObject<SurfaceHandle | null>;
  viewport?: Viewport;
  selectedDescription?: string;
};

export type UseSelectionOptions<T> = SelectionOptionsBase<T> & IdOption<T>;

export type SelectionSurfaceProps = {
  onPointerDownCapture: (event: PointerEvent<Element>) => void;
  onPointerDown: (event: PointerEvent<Element>) => void;
  onPointerMove: (event: PointerEvent<Element>) => void;
  onPointerUp: (event: PointerEvent<Element>) => void;
  onPointerCancel: (event: PointerEvent<Element>) => void;
  onKeyDown: (event: KeyboardEvent<Element>) => void;
  tabIndex: number;
  style: CSSProperties;
  'data-frameable-surface': '';
};

export type SelectionItemProps = {
  onPointerDownCapture: (event: PointerEvent<Element>) => void;
  'data-frameable-item': string;
  'data-frameable-selected'?: '';
  'aria-description'?: string;
};

type SurfaceUserProps = Partial<
  Pick<
    SelectionSurfaceProps,
    | 'onPointerDownCapture'
    | 'onPointerDown'
    | 'onPointerMove'
    | 'onPointerUp'
    | 'onPointerCancel'
    | 'onKeyDown'
    | 'tabIndex'
    | 'style'
  >
>;

type ItemUserProps = Partial<Pick<SelectionItemProps, 'onPointerDownCapture'>>;

export type UseSelectionResult = {
  selected: readonly string[];
  marquee: Frame | null;
  isSelected: (id: string) => boolean;
  selectAll: () => void;
  clear: () => void;
  cancel: () => void;
  getSurfaceProps: <P extends SurfaceUserProps>(
    userProps?: P
  ) => Omit<P, keyof SelectionSurfaceProps> & SelectionSurfaceProps;
  getItemProps: <P extends ItemUserProps>(
    id: string,
    userProps?: P
  ) => Omit<P, keyof SelectionItemProps> & SelectionItemProps;
};

export function useSelection<T>(options: UseSelectionOptions<T>): UseSelectionResult {
  const contextSurface = useSurface();
  const latest = useLatest(options);
  const [marquee, setMarquee] = useState<Frame | null>(null);
  const [controller] = useState(() =>
    createSelectionController<T>({
      options: () => latest.current,
      surface: () => latest.current.surface?.current ?? contextSurface,
      setState: setMarquee,
    })
  );
  const { cancel, clear, remeasure, selectAll } = controller;

  const { zoom, pan } = options.viewport ?? {};
  useEffect(() => remeasure(), [remeasure, zoom, pan?.x, pan?.y]);

  const disabled = Boolean(options.disabled);
  useEffect(() => cancel, [disabled, cancel]);

  const getSurfaceProps = useCallback(
    <P extends SurfaceUserProps>(userProps?: P) => {
      const {
        onPointerDownCapture,
        onPointerDown,
        onPointerMove,
        onPointerUp,
        onPointerCancel,
        onKeyDown,
        tabIndex = -1,
        style,
        ...rest
      } = (userProps ?? {}) as SurfaceUserProps;
      return {
        ...rest,
        onPointerDownCapture: compose(onPointerDownCapture, controller.pointerDownCapture),
        onPointerDown: compose(onPointerDown, controller.pointerDown),
        onPointerMove: compose(onPointerMove, controller.pointerMove),
        onPointerUp: compose(onPointerUp, controller.pointerUp),
        onPointerCancel: compose(onPointerCancel, controller.pointerCancel),
        onKeyDown: compose(onKeyDown, controller.keyDown),
        tabIndex,
        style: { ...style, touchAction: 'none' },
        'data-frameable-surface': '',
      } as Omit<P, keyof SelectionSurfaceProps> & SelectionSurfaceProps;
    },
    [controller]
  );

  const { selected, selectedDescription = 'selected' } = options;
  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const getItemProps = useCallback(
    <P extends ItemUserProps>(id: string, userProps?: P) => {
      const { onPointerDownCapture, ...rest } = (userProps ?? {}) as ItemUserProps;
      return {
        ...rest,
        onPointerDownCapture: compose(onPointerDownCapture, (event: PointerEvent<Element>) =>
          controller.itemPointerDownCapture(id, event)
        ),
        'data-frameable-item': id,
        ...(selectedSet.has(id)
          ? { 'data-frameable-selected': '' as const, 'aria-description': selectedDescription }
          : {}),
      } as Omit<P, keyof SelectionItemProps> & SelectionItemProps;
    },
    [controller, selectedSet, selectedDescription]
  );

  const isSelected = useCallback((id: string) => selectedSet.has(id), [selectedSet]);

  return useMemo(
    () => ({
      selected,
      marquee,
      isSelected,
      selectAll,
      clear,
      cancel,
      getSurfaceProps,
      getItemProps,
    }),
    [selected, marquee, isSelected, selectAll, clear, cancel, getSurfaceProps, getItemProps]
  );
}
