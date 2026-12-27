import type { Frame, Guide, Snapper } from 'frameable-core';
import { IDLE_DRAW, createDrawController } from 'frameable-interactions';
import type { DrawConstraints, DrawOptions } from 'frameable-interactions';
import { computed, shallowRef, toValue, unref } from 'vue';
import type { CSSProperties, ComputedRef, MaybeRef, MaybeRefOrGetter } from 'vue';
import type { Complete } from './complete';
import { whenInterrupted } from './lifecycle';
import { useSurfaceGetter } from './useSurface';
import type { SurfaceOption } from './useSurface';

export type UseDrawOptions = {
  onDraw: (frame: Frame) => void;
  constraints?: MaybeRefOrGetter<DrawConstraints | undefined>;
  defaultSize?: MaybeRefOrGetter<{ width: number; height: number } | undefined>;
  sizeThreshold?: MaybeRefOrGetter<number | undefined>;
  snap?: MaybeRef<Snapper | readonly Snapper[] | undefined>;
  snapThreshold?: MaybeRefOrGetter<number | undefined>;
  dragThreshold?: MaybeRefOrGetter<number | undefined>;
  modifiers?: MaybeRefOrGetter<boolean | undefined>;
  disabled?: MaybeRefOrGetter<boolean | undefined>;
  interactiveSelector?: MaybeRefOrGetter<string | false | undefined>;
  surface?: SurfaceOption;
};

export type DrawProps = {
  onPointerdownCapture: (event: PointerEvent) => void;
  onPointermove: (event: PointerEvent) => void;
  onPointerup: (event: PointerEvent) => void;
  onPointercancel: (event: PointerEvent) => void;
  style: CSSProperties;
};

export type UseDrawResult = {
  isActive: ComputedRef<boolean>;
  frame: ComputedRef<Frame | null>;
  guides: ComputedRef<Guide[]>;
  cancel: () => void;
  getDrawProps: () => DrawProps;
};

export function useDraw(options: UseDrawOptions): UseDrawResult {
  const state = shallowRef(IDLE_DRAW);
  const { pointerDownCapture, pointerMove, pointerUp, pointerCancel, cancel } =
    createDrawController({
      options: (): Complete<DrawOptions> => ({
        onDraw: options.onDraw,
        constraints: toValue(options.constraints),
        defaultSize: toValue(options.defaultSize),
        sizeThreshold: toValue(options.sizeThreshold),
        snap: unref(options.snap),
        snapThreshold: toValue(options.snapThreshold),
        dragThreshold: toValue(options.dragThreshold),
        modifiers: toValue(options.modifiers),
        disabled: toValue(options.disabled),
        interactiveSelector: toValue(options.interactiveSelector),
      }),
      surface: useSurfaceGetter(options.surface),
      setState: next => {
        state.value = next;
      },
    });
  whenInterrupted(() => Boolean(toValue(options.disabled)), cancel);

  return {
    isActive: computed(() => state.value.isActive),
    frame: computed(() => state.value.frame),
    guides: computed(() => state.value.guides),
    cancel,
    getDrawProps: () => ({
      onPointerdownCapture: pointerDownCapture,
      onPointermove: pointerMove,
      onPointerup: pointerUp,
      onPointercancel: pointerCancel,
      style: { touchAction: 'none' },
    }),
  };
}
