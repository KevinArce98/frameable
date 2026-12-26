import type { Constraints, Frame, Guide, PointPair, Snapper, Transaction } from 'frameable-core';
import { IDLE_PINCH, createPinchController } from 'frameable-interactions';
import { computed, shallowRef, toValue, unref } from 'vue';
import type { CSSProperties, ComputedRef, MaybeRef, MaybeRefOrGetter } from 'vue';
import type { PinchOptions } from 'frameable-interactions';
import type { Complete } from './complete';
import { cancelWhenInterrupted } from './lifecycle';
import { useSurfaceGetter } from './useSurface';
import type { SurfaceOption } from './useSurface';

export type PinchController = {
  cancel: () => void;
  transaction?: MaybeRef<Transaction | null>;
};

export type UsePinchOptions = {
  frame: MaybeRefOrGetter<Frame>;
  onChange: (frame: Frame) => void;
  onTransaction?: ((transaction: Transaction) => void) | undefined;
  constraints?: MaybeRefOrGetter<Constraints | undefined>;
  snap?: MaybeRef<Snapper | readonly Snapper[] | undefined>;
  snapThreshold?: MaybeRefOrGetter<number | undefined>;
  rotationThreshold?: MaybeRefOrGetter<number | undefined>;
  canStart?: ((fingers: PointPair) => boolean) | undefined;
  disabled?: MaybeRefOrGetter<boolean | undefined>;
  controller?: PinchController | readonly PinchController[] | undefined;
  surface?: SurfaceOption;
};

export type PinchProps = {
  onPointerdownCapture: (event: PointerEvent) => void;
  onPointermoveCapture: (event: PointerEvent) => void;
  onPointerupCapture: (event: PointerEvent) => void;
  onPointercancelCapture: (event: PointerEvent) => void;
  style: CSSProperties;
};

export type UsePinchResult = {
  isActive: ComputedRef<boolean>;
  guides: ComputedRef<Guide[]>;
  cancel: () => void;
  getPinchProps: () => PinchProps;
};

export function usePinch(options: UsePinchOptions): UsePinchResult {
  const frame = computed(() => ({ ...toValue(options.frame) }));
  const state = shallowRef(IDLE_PINCH);
  const controllers = [options.controller ?? []].flat();
  const controller = createPinchController({
    options: (): Complete<PinchOptions> => ({
      frame: frame.value,
      onChange: options.onChange,
      onTransaction: options.onTransaction,
      constraints: toValue(options.constraints),
      snap: unref(options.snap),
      snapThreshold: toValue(options.snapThreshold),
      rotationThreshold: toValue(options.rotationThreshold),
      canStart: options.canStart,
      disabled: toValue(options.disabled),
      controllers: controllers.map(({ cancel, transaction }) => ({
        cancel,
        transaction: unref(transaction),
      })),
    }),
    surface: useSurfaceGetter(options.surface),
    setState: next => {
      state.value = next;
    },
  });
  const { cancel } = controller;
  cancelWhenInterrupted(() => Boolean(toValue(options.disabled)), cancel);

  return {
    isActive: computed(() => state.value.isActive),
    guides: computed(() => state.value.guides),
    cancel,
    getPinchProps: () => ({
      onPointerdownCapture: controller.pointerDownCapture,
      onPointermoveCapture: controller.pointerMoveCapture,
      onPointerupCapture: controller.pointerUpCapture,
      onPointercancelCapture: controller.pointerCancelCapture,
      style: { touchAction: 'none' },
    }),
  };
}
