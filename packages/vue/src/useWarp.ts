import { warpedCorners } from 'frameable-core';
import type { Corner, Frame, Quad, Warp } from 'frameable-core';
import { CORNER_LABELS, createWarpController } from 'frameable-interactions';
import type { WarpTransaction, WarpOptions } from 'frameable-interactions';
import { computed, shallowRef, toValue } from 'vue';
import type { CSSProperties, ComputedRef, MaybeRefOrGetter } from 'vue';
import type { Complete } from './complete';
import { whenInterrupted } from './lifecycle';
import { useSurfaceGetter } from './useSurface';
import type { SurfaceOption } from './useSurface';

export type UseWarpOptions = {
  frame: MaybeRefOrGetter<Frame>;
  warp?: MaybeRefOrGetter<Warp | undefined>;
  onChange: (warp: Warp) => void;
  onTransaction?: ((transaction: WarpTransaction) => void) | undefined;
  dragThreshold?: MaybeRefOrGetter<number | undefined>;
  disabled?: MaybeRefOrGetter<boolean | undefined>;
  keyboardSteps?: MaybeRefOrGetter<WarpOptions['keyboardSteps']>;
  surface?: SurfaceOption;
};

export type CornerProps = {
  tabindex: number;
  role: string;
  'aria-label': string;
  'aria-roledescription': string;
  'aria-keyshortcuts': string;
  'aria-disabled'?: true;
  onPointerdown: (event: PointerEvent) => void;
  onKeydown: (event: KeyboardEvent) => void;
  style: CSSProperties;
  'data-frameable': 'warp';
  'data-frameable-corner': Corner;
};

export type UseWarpResult = {
  corners: ComputedRef<Quad>;
  isActive: ComputedRef<boolean>;
  transaction: ComputedRef<WarpTransaction | null>;
  transform: (changes: Warp) => void;
  reset: () => void;
  cancel: () => void;
  getCornerProps: (corner: Corner) => CornerProps;
};

function copyOf(warp: Warp = {}): Warp {
  return Object.fromEntries(
    Object.entries(warp).map(([corner, offset]) => [corner, { ...offset }])
  );
}

export function useWarp(options: UseWarpOptions): UseWarpResult {
  const frame = computed(() => ({ ...toValue(options.frame) }));
  const warp = computed(() => copyOf(toValue(options.warp)));
  const transaction = shallowRef<WarpTransaction | null>(null);
  const { pointerDown, keyDown, transform, reset, cancel } = createWarpController({
    options: (): Complete<WarpOptions> => ({
      frame: frame.value,
      warp: warp.value,
      onChange: options.onChange,
      onTransaction: options.onTransaction,
      dragThreshold: toValue(options.dragThreshold),
      disabled: toValue(options.disabled),
      keyboardSteps: toValue(options.keyboardSteps),
    }),
    surface: useSurfaceGetter(options.surface),
    setState: next => {
      transaction.value = next;
    },
  });
  const isDisabled = () => Boolean(toValue(options.disabled));
  whenInterrupted(isDisabled, cancel);

  return {
    corners: computed(() => warpedCorners(frame.value, warp.value)),
    isActive: computed(() => transaction.value !== null),
    transaction: computed(() => transaction.value),
    transform,
    reset,
    cancel,
    getCornerProps: corner => ({
      tabindex: 0,
      role: 'group',
      'aria-label': CORNER_LABELS[corner],
      'aria-roledescription': 'movable corner',
      'aria-keyshortcuts': 'ArrowUp ArrowDown ArrowLeft ArrowRight',
      ...(isDisabled() ? { 'aria-disabled': true } : {}),
      onPointerdown: event => pointerDown(corner, event),
      onKeydown: event => keyDown(corner, event),
      style: isDisabled() ? {} : { touchAction: 'none' },
      'data-frameable': 'warp',
      'data-frameable-corner': corner,
    }),
  };
}
