'use client';
import type { Frame, SelectionMode, Viewport } from 'frameable-core';
import { createSelectionController, idOf } from 'frameable-interactions';
import type {
  IdOption,
  OptionalId,
  SelectionTransaction,
  SurfaceHandle,
} from 'frameable-interactions';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent, RefObject } from 'react';
import { flushSync } from 'react-dom';
import { useSurface } from './Surface';
import { useLatest } from './useLatest';
import { mergeProps } from './mergeProps';
import type { MergedProps, NoProps, UserProps } from './mergeProps';

export type { SelectionTransaction } from 'frameable-interactions';

type SelectionOptionsBase<T> = {
  items: readonly T[];
  selected: readonly string[];
  onChange: (selected: string[]) => void;
  onTransaction?: ((transaction: SelectionTransaction) => void) | undefined;
  getFrame: (item: T) => Frame;
  mode?: SelectionMode | undefined;
  additive?: boolean | undefined;
  disabled?: boolean | undefined;
  dragThreshold?: number | undefined;
  interactiveSelector?: string | false | undefined;
  surface?: RefObject<SurfaceHandle | null> | undefined;
  viewport?: Viewport | undefined;
  selectedDescription?: string | undefined;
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

export type UseSelectionResult<T> = {
  selected: readonly string[];
  marquee: Frame | null;
  isSelected: (id: string) => boolean;
  selectAll: () => void;
  clear: () => void;
  cancel: () => void;
  getSurfaceProps: <P extends object = NoProps>(
    userProps?: P & UserProps
  ) => MergedProps<P, SelectionSurfaceProps>;
  getItemProps: <P extends object = NoProps>(
    item: T,
    userProps?: P & UserProps
  ) => MergedProps<P, SelectionItemProps>;
};

export function useSelection<T extends { id: string }>(
  options: SelectionOptionsBase<T> & OptionalId<T>
): UseSelectionResult<T>;
export function useSelection<T>(
  options: SelectionOptionsBase<T> & { getId: (item: T) => string }
): UseSelectionResult<T>;
export function useSelection<T>(options: UseSelectionOptions<T>): UseSelectionResult<T>;
export function useSelection<T>(
  options: SelectionOptionsBase<T> & OptionalId<T>
): UseSelectionResult<T> {
  const contextSurface = useSurface();
  const latest = useLatest(options);
  const [marquee, setMarquee] = useState<Frame | null>(null);
  const [controller] = useState(() =>
    createSelectionController<T>({
      options: () => latest.current,
      surface: () => latest.current.surface?.current ?? contextSurface,
      setState: setMarquee,
      batch: flushSync,
    })
  );
  const { cancel, clear, remeasure, selectAll } = controller;

  const { zoom, pan } = options.viewport ?? {};
  useEffect(() => remeasure(), [remeasure, zoom, pan?.x, pan?.y]);

  const disabled = Boolean(options.disabled);
  useEffect(() => cancel, [disabled, cancel]);

  const getSurfaceProps = useCallback(
    <P extends object = NoProps>(userProps?: P & UserProps) =>
      mergeProps<P, SelectionSurfaceProps>(userProps, {
        onPointerDownCapture: controller.pointerDownCapture,
        onPointerDown: controller.pointerDown,
        onPointerMove: controller.pointerMove,
        onPointerUp: controller.pointerUp,
        onPointerCancel: controller.pointerCancel,
        onKeyDown: controller.keyDown,
        tabIndex: -1,
        style: { touchAction: 'none' },
        'data-frameable-surface': '',
      }),
    [controller]
  );

  const { selected, selectedDescription = 'selected', getId } = options;
  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const onItemPointerDownCapture = useCallback(
    (event: PointerEvent<Element>) => {
      const id = event.currentTarget.getAttribute('data-frameable-item');
      if (id !== null) controller.itemPointerDownCapture(id, event);
    },
    [controller]
  );

  const getItemProps = useCallback(
    <P extends object = NoProps>(item: T, userProps?: P & UserProps) => {
      const id = idOf(item, getId);
      return mergeProps<P, SelectionItemProps>(userProps, {
        onPointerDownCapture: onItemPointerDownCapture,
        'data-frameable-item': id,
        ...(selectedSet.has(id)
          ? { 'data-frameable-selected': '', 'aria-description': selectedDescription }
          : {}),
      });
    },
    [onItemPointerDownCapture, selectedSet, selectedDescription, getId]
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
