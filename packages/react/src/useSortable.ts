'use client';
import type { Frame, SortableList } from 'frameable-core';
import {
  createSortableController,
  idOf,
  labelOf,
  listAttributes,
  sortableElementId,
  touchStyle,
} from 'frameable-interactions';
import type {
  IdOption,
  SortListAttributes,
  SortTransaction,
  SurfaceHandle,
} from 'frameable-interactions';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CSSProperties, FocusEvent, KeyboardEvent, PointerEvent, RefObject } from 'react';
import { flushSync } from 'react-dom';
import { useSurface } from './Surface';
import { useLatest } from './useLatest';
import { mergeProps } from './mergeProps';
import type { MergedProps, NoProps, UserProps } from './mergeProps';

export type { SortTransaction } from 'frameable-interactions';

type SortableOptionsBase<T> = {
  lists: readonly SortableList<T>[];
  getFrame: (item: T) => Frame;
  getLabel?: (item: T) => string;
  onChange: (lists: SortableList<T>[]) => void;
  onTransaction?: (transaction: SortTransaction<T>) => void;
  dragThreshold?: number;
  pressDelay?: number;
  disabled?: boolean;
  interactiveSelector?: string | false;
  surface?: RefObject<SurfaceHandle | null>;
};

export type UseSortableOptions<T> = SortableOptionsBase<T> & IdOption<T>;

export type SortListProps = SortListAttributes;

export type SortItemProps = {
  id: string;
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
  getItemProps: <P extends object = NoProps>(
    item: T,
    userProps?: P & UserProps
  ) => MergedProps<P, SortItemProps>;
  getListProps: <P extends object = NoProps>(
    listId: string,
    userProps?: P & UserProps
  ) => MergedProps<P, SortListProps>;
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
      batch: flushSync,
    })
  );
  const { cancel } = controller;

  const disabled = Boolean(options.disabled);
  useEffect(() => cancel, [disabled, cancel]);

  const activeId = transaction?.itemId ?? null;
  const { getId, getLabel, pressDelay } = options;
  const getItemProps = useCallback(
    <P extends object = NoProps>(item: T, userProps?: P & UserProps) => {
      const id = idOf(item, getId);
      return mergeProps<P, SortItemProps>(userProps, {
        id: sortableElementId(id),
        tabIndex: 0,
        role: 'listitem',
        'aria-label': labelOf(item, { getId, getLabel }),
        'aria-roledescription': 'sortable item',
        'aria-keyshortcuts': 'Enter',
        ...(disabled ? { 'aria-disabled': true as const } : {}),
        onPointerDown: event => controller.pointerDown(item, event),
        onKeyDown: event => controller.keyDown(item, event),
        onBlur: controller.blur,
        style: touchStyle({ disabled, pressDelay }),
        'data-frameable': 'sort',
        'data-frameable-sortable': id,
        ...(id === activeId ? { 'data-frameable-sorting': '' as const } : {}),
      });
    },
    [controller, activeId, getId, getLabel, disabled, pressDelay]
  );

  const { lists } = options;
  const getListProps = useCallback(
    <P extends object = NoProps>(listId: string, userProps?: P & UserProps) => {
      const list = lists.find(({ id }) => id === listId);
      if (!list) throw new Error(`frameable: useSortable has no list "${listId}".`);
      return mergeProps<P, SortListProps>(userProps, listAttributes(list, getId));
    },
    [lists, getId]
  );

  return useMemo(
    () => ({
      activeId,
      draggedFrame: transaction?.frame ?? null,
      transaction,
      cancel,
      getItemProps,
      getListProps,
    }),
    [activeId, transaction, cancel, getItemProps, getListProps]
  );
}
