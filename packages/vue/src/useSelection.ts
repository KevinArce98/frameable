import type { Frame, SelectionMode, Viewport } from 'frameable-core';
import { createSelectionController, idOf } from 'frameable-interactions';
import type {
  IdOption,
  OptionalId,
  SelectionTransaction,
  SelectionOptions,
} from 'frameable-interactions';
import { computed, shallowRef, toValue } from 'vue';
import type { CSSProperties, ComputedRef, MaybeRefOrGetter } from 'vue';
import type { Complete } from './complete';
import { afterViewportChange, cancelWhenInterrupted } from './lifecycle';
import { useSurfaceGetter } from './useSurface';
import type { SurfaceOption } from './useSurface';

type SelectionOptionsBase<T> = {
  items: MaybeRefOrGetter<readonly T[]>;
  selected: MaybeRefOrGetter<readonly string[]>;
  onChange: (selected: string[]) => void;
  onTransaction?: ((transaction: SelectionTransaction) => void) | undefined;
  getFrame: (item: T) => Frame;
  mode?: MaybeRefOrGetter<SelectionMode | undefined>;
  additive?: MaybeRefOrGetter<boolean | undefined>;
  disabled?: MaybeRefOrGetter<boolean | undefined>;
  dragThreshold?: MaybeRefOrGetter<number | undefined>;
  interactiveSelector?: MaybeRefOrGetter<string | false | undefined>;
  surface?: SurfaceOption;
  viewport?: MaybeRefOrGetter<Viewport | undefined>;
  selectedDescription?: MaybeRefOrGetter<string | undefined>;
};

export type UseSelectionOptions<T> = SelectionOptionsBase<T> & IdOption<T>;

export type SelectionSurfaceProps = {
  onPointerdownCapture: (event: PointerEvent) => void;
  onPointerdown: (event: PointerEvent) => void;
  onPointermove: (event: PointerEvent) => void;
  onPointerup: (event: PointerEvent) => void;
  onPointercancel: (event: PointerEvent) => void;
  onKeydown: (event: KeyboardEvent) => void;
  tabindex: number;
  style: CSSProperties;
  'data-frameable-surface': '';
};

export type SelectionItemProps = {
  onPointerdownCapture: (event: PointerEvent) => void;
  'data-frameable-item': string;
  'data-frameable-selected'?: '';
  'aria-description'?: string;
};

export type UseSelectionResult<T> = {
  selected: ComputedRef<readonly string[]>;
  marquee: ComputedRef<Frame | null>;
  isSelected: (id: string) => boolean;
  selectAll: () => void;
  clear: () => void;
  cancel: () => void;
  getSurfaceProps: () => SelectionSurfaceProps;
  getItemProps: (item: T) => SelectionItemProps;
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
  const { getFrame, getId } = options;
  const selected = computed(() => [...toValue(options.selected)]);
  const selectedSet = computed(() => new Set(selected.value));
  const marquee = shallowRef<Frame | null>(null);
  const viewport = () => toValue(options.viewport);
  const controller = createSelectionController<T>({
    options: (): Complete<SelectionOptions<T>> => ({
      items: toValue(options.items),
      selected: selected.value,
      onChange: options.onChange,
      onTransaction: options.onTransaction,
      getFrame,
      getId,
      mode: toValue(options.mode),
      additive: toValue(options.additive),
      disabled: toValue(options.disabled),
      dragThreshold: toValue(options.dragThreshold),
      interactiveSelector: toValue(options.interactiveSelector),
      viewport: viewport(),
    }),
    surface: useSurfaceGetter(options.surface),
    setState: next => {
      marquee.value = next;
    },
  });
  const { cancel, clear, selectAll } = controller;
  afterViewportChange(viewport, controller.remeasure);
  cancelWhenInterrupted(() => Boolean(toValue(options.disabled)), cancel);

  const isSelected = (id: string) => selectedSet.value.has(id);

  return {
    selected,
    marquee: computed(() => marquee.value),
    isSelected,
    selectAll,
    clear,
    cancel,
    getSurfaceProps: () => ({
      onPointerdownCapture: controller.pointerDownCapture,
      onPointerdown: controller.pointerDown,
      onPointermove: controller.pointerMove,
      onPointerup: controller.pointerUp,
      onPointercancel: controller.pointerCancel,
      onKeydown: controller.keyDown,
      tabindex: -1,
      style: { touchAction: 'none' },
      'data-frameable-surface': '',
    }),
    getItemProps: item => {
      const id = idOf(item, getId);
      return {
        onPointerdownCapture: event => controller.itemPointerDownCapture(id, event),
        'data-frameable-item': id,
        ...(isSelected(id)
          ? {
              'data-frameable-selected': '',
              'aria-description': toValue(options.selectedDescription) ?? 'selected',
            }
          : {}),
      };
    },
  };
}
