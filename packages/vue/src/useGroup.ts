import type { Constraints, Frame, SizeLimits, Transaction } from 'frameable-core';
import {
  EMPTY_FRAME,
  IDLE_GROUP,
  boundsOfMembers,
  constraintsOfGroup,
  createGroupController,
  groupMembers,
  groupRotation,
  memberIds,
} from 'frameable-interactions';
import type {
  GroupTransaction,
  GroupUpdate,
  IdOption,
  OptionalId,
  NonUniformScale,
  Rearrange,
} from 'frameable-interactions';
import { computed, shallowRef, toValue, watch } from 'vue';
import type { ComputedRef, MaybeRefOrGetter } from 'vue';
import { useInterruptibleFrame } from './useFrame';
import type { FrameController, UseFrameOptions } from './useFrame';
import type { PinchController } from './usePinch';

type GroupOptionsBase<T> = Omit<
  UseFrameOptions,
  'frame' | 'onChange' | 'onTransaction' | 'onDuplicate'
> & {
  items: MaybeRefOrGetter<readonly T[]>;
  getFrame: (item: T) => Frame;
  memberConstraints?: MaybeRefOrGetter<SizeLimits | undefined>;
  nonUniformScale?: MaybeRefOrGetter<NonUniformScale | undefined>;
  onChange: (updates: GroupUpdate[]) => void;
  onTransaction?: ((transaction: GroupTransaction) => void) | undefined;
  onDuplicate?: ((transaction: GroupTransaction) => void) | undefined;
};

export type UseGroupOptions<T> = GroupOptionsBase<T> & IdOption<T>;

export type GroupPinchOptions = {
  frame: ComputedRef<Frame>;
  onChange: (frame: Frame) => void;
  onTransaction: (transaction: Transaction) => void;
  constraints?: MaybeRefOrGetter<Constraints | undefined>;
  disabled: ComputedRef<boolean>;
  controller: PinchController;
};

export type UseGroupResult = FrameController & {
  arrange: (rearrange: Rearrange) => void;
  getTransformerProps: () => { controller: FrameController };
  getPinchOptions: () => GroupPinchOptions;
};

export function useGroup<T extends { id: string }>(
  options: GroupOptionsBase<T> & OptionalId<T>
): UseGroupResult;
export function useGroup<T>(
  options: GroupOptionsBase<T> & { getId: (item: T) => string }
): UseGroupResult;
export function useGroup<T>(options: UseGroupOptions<T>): UseGroupResult;
export function useGroup<T>(options: GroupOptionsBase<T> & OptionalId<T>): UseGroupResult {
  const { getFrame, getId } = options;
  const members = computed(() =>
    groupMembers(toValue(options.items), item => ({ ...getFrame(item) }), getId)
  );
  const state = shallowRef(IDLE_GROUP);
  const bounds = computed(() =>
    boundsOfMembers(members.value, groupRotation(members.value, state.value.settled))
  );
  const frame = computed(() => state.value.live ?? bounds.value);
  const { own, pinch, arrange } = createGroupController({
    members: () => members.value,
    frame: () => frame.value,
    options: () => ({
      onChange: options.onChange,
      onTransaction: options.onTransaction,
      onDuplicate: options.onDuplicate,
      disabled: toValue(options.disabled),
    }),
    setState: next => {
      state.value = next;
    },
  });

  const constraints = computed(() => {
    const { from } = state.value;
    return constraintsOfGroup(from?.members ?? members.value, from?.group ?? frame.value, {
      constraints: toValue(options.constraints),
      memberConstraints: toValue(options.memberConstraints),
      nonUniformScale: toValue(options.nonUniformScale),
    });
  });

  const requiredFrame = computed(() => frame.value ?? EMPTY_FRAME);
  const disabled = computed(() => Boolean(toValue(options.disabled)) || frame.value === null);
  const ids = computed(() => memberIds(members.value));
  let transformedIds = '';
  const rememberIds = () => {
    transformedIds = ids.value;
  };
  const { result, interrupt } = useInterruptibleFrame(
    {
      ...options,
      constraints: () => constraints.value.drag,
      frame: requiredFrame,
      disabled,
      onChange: own.change,
      onTransaction: transaction => {
        if (transaction.phase === 'start') rememberIds();
        own.transact(transaction);
      },
      onDuplicate: options.onDuplicate && own.duplicate,
    },
    rememberIds
  );
  const { cancel, transaction } = result;
  watch(ids, currentIds => {
    if (currentIds !== transformedIds) interrupt();
  });

  const pinchOptions: GroupPinchOptions = {
    frame: requiredFrame,
    onChange: pinch.change,
    onTransaction: pinch.transact,
    constraints: () => constraints.value.pinch,
    disabled: computed(() => {
      const { pinchedIds } = state.value;
      return disabled.value || (pinchedIds !== null && pinchedIds !== ids.value);
    }),
    controller: { cancel, transaction },
  };
  const controller: FrameController = { ...result, frame };
  return {
    ...controller,
    arrange,
    getTransformerProps: () => ({ controller }),
    getPinchOptions: () => pinchOptions,
  };
}
