import type { Frame, SortableList } from 'frameable-core';
import { createSortableController, idOf, labelOf } from 'frameable-interactions';
import type { IdOption, SortTransaction } from 'frameable-interactions';
import { computed, shallowRef, toValue } from 'vue';
import type { CSSProperties, ComputedRef, MaybeRefOrGetter } from 'vue';
import { cancelWhenInterrupted } from './lifecycle';
import { useSurfaceGetter } from './useSurface';
import type { SurfaceOption } from './useSurface';

type SortableOptionsBase<T> = {
  lists: MaybeRefOrGetter<readonly SortableList<T>[]>;
  getFrame: (item: T) => Frame;
  getLabel?: ((item: T) => string) | undefined;
  onChange: (lists: SortableList<T>[]) => void;
  onTransaction?: ((transaction: SortTransaction<T>) => void) | undefined;
  dragThreshold?: MaybeRefOrGetter<number | undefined>;
  disabled?: MaybeRefOrGetter<boolean | undefined>;
  interactiveSelector?: MaybeRefOrGetter<string | false | undefined>;
  surface?: SurfaceOption;
};

export type UseSortableOptions<T> = SortableOptionsBase<T> & IdOption<T>;

export type SortItemProps = {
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
};

export function useSortable<T>(options: UseSortableOptions<T>): UseSortableResult<T> {
  const { getFrame, getId, getLabel }: SortableOptionsBase<T> & { getId?: (item: T) => string } =
    options;
  const lists = computed(() =>
    toValue(options.lists).map(list => ({ ...list, items: [...list.items] }))
  );
  const transaction = shallowRef<SortTransaction<T> | null>(null);
  const { pointerDown, keyDown, blur, cancel } = createSortableController<T>({
    options: () => ({
      lists: lists.value,
      getFrame,
      getId,
      getLabel,
      onChange: options.onChange,
      onTransaction: options.onTransaction,
      dragThreshold: toValue(options.dragThreshold),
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
    getItemProps: item => {
      const id = idOf(item, getId);
      return {
        tabindex: 0,
        role: 'group',
        'aria-label': labelOf(item, { getId, getLabel }),
        'aria-roledescription': 'sortable item',
        'aria-keyshortcuts': 'Enter',
        ...(isDisabled() ? { 'aria-disabled': true } : {}),
        onPointerdown: event => pointerDown(item, event),
        onKeydown: event => keyDown(item, event),
        onBlur: blur,
        style: isDisabled() ? {} : { touchAction: 'none' },
        'data-frameable': 'sort',
        'data-frameable-sortable': id,
        ...(id === activeId.value ? { 'data-frameable-sorting': '' } : {}),
      };
    },
  };
}
