'use client';
import type { Frame, SortableList } from 'frameable-core';
import { createSortableController, idOf, labelOf } from 'frameable-interactions';
import type { IdOption, SortTransaction, SurfaceHandle } from 'frameable-interactions';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CSSProperties, FocusEvent, KeyboardEvent, PointerEvent, RefObject } from 'react';
import { useSurface } from './Surface';
import { useLatest } from './useLatest';

export type { SortTransaction } from 'frameable-interactions';

type SortableOptionsBase<T> = {
  lists: readonly SortableList<T>[];
  getFrame: (item: T) => Frame;
  getLabel?: (item: T) => string;
  onChange: (lists: SortableList<T>[]) => void;
  onTransaction?: (transaction: SortTransaction<T>) => void;
  dragThreshold?: number;
  disabled?: boolean;
  interactiveSelector?: string | false;
  surface?: RefObject<SurfaceHandle | null>;
};

export type UseSortableOptions<T> = SortableOptionsBase<T> & IdOption<T>;

export type SortItemProps = {
  tabIndex: number;
  role: string;
  'aria-label': string;
  'aria-roledescription': string;
  'aria-keyshortcuts': string;
  'aria-disabled'?: true;
  onPointerDown: (event: PointerEvent<Element>) => void;
  onKeyDown: (event: KeyboardEvent<Element>) => void;
  onBlur: (event: FocusEvent<Element>) => void;
  style: CSSProperties;
  'data-frameable': 'sort';
  'data-frameable-sortable': string;
  'data-frameable-sorting'?: '';
};

export type UseSortableResult<T> = {
  activeId: string | null;
  draggedFrame: Frame | null;
  transaction: SortTransaction<T> | null;
  cancel: () => void;
  getItemProps: (item: T) => SortItemProps;
};

export function useSortable<T>(options: UseSortableOptions<T>): UseSortableResult<T> {
  const contextSurface = useSurface();
  const latest = useLatest(options as SortableOptionsBase<T> & { getId?: (item: T) => string });
  const [transaction, setTransaction] = useState<SortTransaction<T> | null>(null);
  const [controller] = useState(() =>
    createSortableController<T>({
      options: () => latest.current,
      surface: () => latest.current.surface?.current ?? contextSurface,
      setState: setTransaction,
    })
  );
  const { cancel } = controller;

  const disabled = Boolean(options.disabled);
  useEffect(() => cancel, [disabled, cancel]);

  const activeId = transaction?.itemId ?? null;
  const { getId, getLabel } = options;
  const getItemProps = useCallback(
    (item: T): SortItemProps => {
      const id = idOf(item, getId);
      return {
        tabIndex: 0,
        role: 'group',
        'aria-label': labelOf(item, { getId, getLabel }),
        'aria-roledescription': 'sortable item',
        'aria-keyshortcuts': 'Enter',
        ...(disabled ? { 'aria-disabled': true as const } : {}),
        onPointerDown: event => controller.pointerDown(item, event),
        onKeyDown: event => controller.keyDown(item, event),
        onBlur: controller.blur,
        style: disabled ? {} : { touchAction: 'none' },
        'data-frameable': 'sort',
        'data-frameable-sortable': id,
        ...(id === activeId ? { 'data-frameable-sorting': '' as const } : {}),
      };
    },
    [controller, activeId, getId, getLabel, disabled]
  );

  return useMemo(
    () => ({
      activeId,
      draggedFrame: transaction?.frame ?? null,
      transaction,
      cancel,
      getItemProps,
    }),
    [activeId, transaction, cancel, getItemProps]
  );
}
