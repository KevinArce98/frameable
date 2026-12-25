import type { Frame, Guide, Snapper } from 'frameable-core';
import { IDLE_DRAW, createDrawController } from 'frameable-interactions';
import type { DrawConstraints } from 'frameable-interactions';
import { computed, shallowRef, toValue, unref } from 'vue';
import type { CSSProperties, ComputedRef, MaybeRef, MaybeRefOrGetter } from 'vue';
import { cancelWhenInterrupted } from './lifecycle';
import { useSurfaceGetter } from './useSurface';
import type { SurfaceOption } from './useSurface';

export type UseDrawOptions = {
  onDraw: (frame: Frame) => void;
  constraints?: MaybeRefOrGetter<DrawConstraints | undefined>;
  snap?: MaybeRef<Snapper | Snapper[] | undefined>;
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
  frame: ComputedRef<Frame | null>;
  guides: ComputedRef<Guide[]>;
  cancel: () => void;
  getDrawProps: () => DrawProps;
};

export function useDraw(options: UseDrawOptions): UseDrawResult {
  const state = shallowRef(IDLE_DRAW);
  const { pointerDownCapture, pointerMove, pointerUp, pointerCancel, cancel } =
    createDrawController({
      options: () => ({
        onDraw: options.onDraw,
        constraints: toValue(options.constraints),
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
  cancelWhenInterrupted(() => Boolean(toValue(options.disabled)), cancel);

  return {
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
