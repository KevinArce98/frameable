import type {
  Constraints,
  Frame,
  Guide,
  Handle,
  Operation,
  SkewHandle,
  Snapper,
  Transaction,
} from 'frameable-core';
import { IDLE_FRAME, allowedOperations, createFrameController } from 'frameable-interactions';
import type { Inertia, KeyboardSteps } from 'frameable-interactions';
import { computed, shallowRef, toValue, unref } from 'vue';
import type { CSSProperties, ComputedRef, MaybeRef, MaybeRefOrGetter } from 'vue';
import { cancelWhenInterrupted } from './lifecycle';
import { useSurfaceGetter } from './useSurface';
import type { SurfaceOption } from './useSurface';

export type UseFrameOptions = {
  frame: MaybeRefOrGetter<Frame>;
  onChange: (frame: Frame) => void;
  onTransaction?: ((transaction: Transaction) => void) | undefined;
  constraints?: MaybeRefOrGetter<Constraints | undefined>;
  snap?: MaybeRef<Snapper | Snapper[] | undefined>;
  snapThreshold?: MaybeRefOrGetter<number | undefined>;
  dragThreshold?: MaybeRefOrGetter<number | undefined>;
  disabled?: MaybeRefOrGetter<boolean | undefined>;
  interactiveSelector?: MaybeRefOrGetter<string | false | undefined>;
  modifiers?: MaybeRefOrGetter<boolean | undefined>;
  keyboardSteps?: MaybeRefOrGetter<KeyboardSteps | undefined>;
  onDuplicate?: ((transaction: Transaction) => void) | undefined;
  inertia?: MaybeRefOrGetter<Inertia | undefined>;
  label?: MaybeRefOrGetter<string | undefined>;
  surface?: SurfaceOption;
};

export type PointerProps = {
  onPointerdown: (event: PointerEvent) => void;
  onPointermove: (event: PointerEvent) => void;
  onPointerup: (event: PointerEvent) => void;
  onPointercancel: (event: PointerEvent) => void;
  style: CSSProperties;
  'data-frameable': Operation;
  'data-frameable-handle'?: Handle;
};

export type KeyboardProps = {
  tabindex: number;
  role: string;
  'aria-label': string;
  'aria-roledescription': string;
  'aria-keyshortcuts': string;
  'aria-disabled'?: true;
  'data-frameable-keys': '';
  onKeydown: (event: KeyboardEvent) => void;
  onBlur: (event: FocusEvent) => void;
};

export type UseFrameResult = {
  frame: ComputedRef<Frame>;
  isActive: ComputedRef<boolean>;
  transaction: ComputedRef<Transaction | null>;
  guides: ComputedRef<Guide[]>;
  operations: ComputedRef<readonly Operation[]>;
  transform: (changes: Partial<Frame>) => void;
  cancel: () => void;
  getDragProps: () => PointerProps;
  getHandleProps: (handle: Handle) => PointerProps;
  getRotateProps: () => PointerProps;
  getSkewProps: (handle: SkewHandle) => PointerProps;
  getKeyboardProps: () => KeyboardProps;
};

export type FrameController = Omit<UseFrameResult, 'frame'> & {
  frame: ComputedRef<Frame | null>;
};

export function useFrame(options: UseFrameOptions): UseFrameResult {
  return useFrameWithPress(options, () => undefined);
}

export function useFrameWithPress(options: UseFrameOptions, onPress: () => void): UseFrameResult {
  const frame = computed(() => ({ ...toValue(options.frame) }));
  const state = shallowRef(IDLE_FRAME);
  const { pointerDown, pointerMove, pointerUp, pointerCancel, keyDown, blur, transform, cancel } =
    createFrameController({
      options: () => ({
        frame: frame.value,
        onChange: options.onChange,
        onTransaction: options.onTransaction,
        constraints: toValue(options.constraints),
        snap: unref(options.snap),
        snapThreshold: toValue(options.snapThreshold),
        dragThreshold: toValue(options.dragThreshold),
        disabled: toValue(options.disabled),
        interactiveSelector: toValue(options.interactiveSelector),
        modifiers: toValue(options.modifiers),
        keyboardSteps: toValue(options.keyboardSteps),
        onDuplicate: options.onDuplicate,
        inertia: toValue(options.inertia),
      }),
      surface: useSurfaceGetter(options.surface),
      setState: next => {
        state.value = next;
      },
    });
  const isDisabled = () => Boolean(toValue(options.disabled));
  cancelWhenInterrupted(isDisabled, cancel);

  const pointerProps = (kind: Operation, handle?: Handle): PointerProps => ({
    onPointerdown: event => {
      onPress();
      pointerDown(kind, event, handle);
    },
    onPointermove: pointerMove,
    onPointerup: pointerUp,
    onPointercancel: pointerCancel,
    style: isDisabled() ? {} : { touchAction: 'none' },
    'data-frameable': kind,
    ...(handle ? { 'data-frameable-handle': handle } : {}),
  });

  return {
    frame,
    isActive: computed(() => state.value.transaction !== null),
    transaction: computed(() => state.value.transaction),
    guides: computed(() => state.value.guides),
    operations: computed(() => allowedOperations(toValue(options.constraints)?.operations)),
    transform,
    cancel,
    getDragProps: () => pointerProps('move'),
    getHandleProps: handle => pointerProps('resize', handle),
    getRotateProps: () => pointerProps('rotate'),
    getSkewProps: handle => pointerProps('skew', handle),
    getKeyboardProps: () => ({
      tabindex: 0,
      role: 'group',
      'aria-label': toValue(options.label) ?? 'Frame',
      'aria-roledescription': 'movable frame',
      'aria-keyshortcuts': 'Enter',
      ...(isDisabled() ? { 'aria-disabled': true } : {}),
      'data-frameable-keys': '',
      onKeydown: keyDown,
      onBlur: blur,
    }),
  };
}
