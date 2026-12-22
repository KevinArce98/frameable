import type { Constraints, Frame, Transaction } from 'frameable-core';
import { createPinchController } from 'frameable-interactions';
import { computed, shallowRef, toValue, unref } from 'vue';
import type { CSSProperties, ComputedRef, MaybeRef, MaybeRefOrGetter } from 'vue';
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
  cancel: () => void;
  getPinchProps: () => PinchProps;
};

export function usePinch(options: UsePinchOptions): UsePinchResult {
  const frame = computed(() => ({ ...toValue(options.frame) }));
  const isActive = shallowRef(false);
  const controllers = [options.controller ?? []].flat();
  const controller = createPinchController({
    options: () => ({
      frame: frame.value,
      onChange: options.onChange,
      onTransaction: options.onTransaction,
      constraints: toValue(options.constraints),
      disabled: toValue(options.disabled),
      controllers: controllers.map(({ cancel, transaction }) => ({
        cancel,
        transaction: unref(transaction),
      })),
    }),
    surface: useSurfaceGetter(options.surface),
    setState: next => {
      isActive.value = next;
    },
  });
  const { cancel } = controller;
  cancelWhenInterrupted(() => Boolean(toValue(options.disabled)), cancel);

  return {
    isActive: computed(() => isActive.value),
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
