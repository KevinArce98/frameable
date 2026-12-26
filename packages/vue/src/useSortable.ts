import type { Frame, SortPosition, SortableList } from 'frameable-core';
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
  OptionalId,
  SortListAttributes,
  SortTransaction,
  SortableOptions,
} from 'frameable-interactions';
import { computed, shallowRef, toValue } from 'vue';
import type { CSSProperties, ComputedRef, MaybeRefOrGetter } from 'vue';
import type { Complete } from './complete';
import { cancelWhenInterrupted } from './lifecycle';
import { useSurfaceGetter } from './useSurface';
import type { SurfaceOption } from './useSurface';

type SortableOptionsBase<T> = {
  lists: MaybeRefOrGetter<readonly SortableList<T>[]>;
  getFrame: (item: T) => Frame;
  getLabel?: ((item: T) => string) | undefined;
  onChange: (lists: SortableList<T>[]) => void;
  onTransaction?: ((transaction: SortTransaction<T>) => void) | undefined;
  canDrop?: ((item: T, to: SortPosition, from: SortPosition) => boolean) | undefined;
  dragThreshold?: MaybeRefOrGetter<number | undefined>;
  pressDelay?: MaybeRefOrGetter<number | undefined>;
  disabled?: MaybeRefOrGetter<boolean | undefined>;
  interactiveSelector?: MaybeRefOrGetter<string | false | undefined>;
  surface?: SurfaceOption;
};

export type UseSortableOptions<T> = SortableOptionsBase<T> & IdOption<T>;

export type SortListProps = SortListAttributes;

export type SortItemProps = {
  id: string;
  tabindex: number;
  role: string;
  'aria-label': string;
  'aria-roledescription': string;
  'aria-keyshortcuts': string;
  'aria-disabled'?: true;
  onPointerdown: (event: PointerEvent) => void;
  onKeydown: (event: KeyboardEvent) => void;
  onBlur: (event: FocusEvent) => void;
  style: CSSProperties;
  'data-frameable': 'sort';
  'data-frameable-sortable': string;
  'data-frameable-sorting'?: '';
};

export type UseSortableResult<T> = {
  activeId: ComputedRef<string | null>;
  draggedFrame: ComputedRef<Frame | null>;
  transaction: ComputedRef<SortTransaction<T> | null>;
  cancel: () => void;
  getItemProps: (item: T) => SortItemProps;
  getListProps: (listId: string) => SortListProps;
};

export function useSortable<T extends { id: string }>(
  options: SortableOptionsBase<T> & OptionalId<T>
): UseSortableResult<T>;
export function useSortable<T>(
  options: SortableOptionsBase<T> & { getId: (item: T) => string }
): UseSortableResult<T>;
export function useSortable<T>(options: UseSortableOptions<T>): UseSortableResult<T>;
export function useSortable<T>(
  options: SortableOptionsBase<T> & OptionalId<T>
): UseSortableResult<T> {
  const { getFrame, getId, getLabel } = options;
  const originals = new WeakMap<SortableList<T>, SortableList<T>>();
  const lists = computed(() =>
    toValue(options.lists).map(list => {
      const copy = { ...list, items: [...list.items] };
      originals.set(copy, list);
      return copy;
    })
  );
  const transaction = shallowRef<SortTransaction<T> | null>(null);
  const { pointerDown, keyDown, blur, cancel } = createSortableController<T>({
    options: (): Complete<SortableOptions<T>> => ({
      lists: lists.value,
      getFrame,
      getId,
      getLabel,
      onChange: next => options.onChange(next.map(list => originals.get(list) ?? list)),
      onTransaction: options.onTransaction,
      canDrop: options.canDrop,
      dragThreshold: toValue(options.dragThreshold),
      pressDelay: toValue(options.pressDelay),
      disabled: toValue(options.disabled),
      interactiveSelector: toValue(options.interactiveSelector),
    }),
    surface: useSurfaceGetter(options.surface),
    setState: next => {
      transaction.value = next;
    },
  });
  const isDisabled = () => Boolean(toValue(options.disabled));
  cancelWhenInterrupted(isDisabled, cancel);

  const activeId = computed(() => transaction.value?.itemId ?? null);
  return {
    activeId,
    draggedFrame: computed(() => transaction.value?.frame ?? null),
    transaction: computed(() => transaction.value),
    cancel,
    getListProps: listId => {
      const list = lists.value.find(({ id }) => id === listId);
      if (!list) throw new Error(`frameable: useSortable has no list "${listId}".`);
      return listAttributes(list, getId);
    },
    getItemProps: item => {
      const id = idOf(item, getId);
      return {
        id: sortableElementId(id),
        tabindex: 0,
        role: 'listitem',
        'aria-label': labelOf(item, { getId, getLabel }),
        'aria-roledescription': 'sortable item',
        'aria-keyshortcuts': 'Enter',
        ...(isDisabled() ? { 'aria-disabled': true } : {}),
        onPointerdown: event => pointerDown(item, event),
        onKeydown: event => keyDown(item, event),
        onBlur: blur,
        style: touchStyle({ disabled: isDisabled(), pressDelay: toValue(options.pressDelay) }),
        'data-frameable': 'sort',
        'data-frameable-sortable': id,
        ...(id === activeId.value ? { 'data-frameable-sorting': '' } : {}),
      };
    },
  };
}
