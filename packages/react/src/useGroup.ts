'use client';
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
  GroupMember,
  GroupTransaction,
  GroupUpdate,
  IdOption,
  NonUniformScale,
  OptionalId,
  Rearrange,
} from 'frameable-interactions';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useInterruptibleFrame } from './useFrame';
import type { FrameController, UseFrameOptions, UseFrameResult } from './useFrame';
import { useLatest } from './useLatest';
import type { PinchController } from './usePinch';
import { useStable } from './useStable';

export type {
  GroupMemberChange,
  GroupTransaction,
  GroupUpdate,
  Rearrange,
} from 'frameable-interactions';

type GroupOptionsBase<T> = Omit<
  UseFrameOptions,
  'frame' | 'onChange' | 'onTransaction' | 'onDuplicate'
> & {
  items: readonly T[];
  getFrame: (item: T) => Frame;
  memberConstraints?: SizeLimits | undefined;
  nonUniformScale?: NonUniformScale | undefined;
  onChange: (updates: GroupUpdate[]) => void;
  onTransaction?: ((transaction: GroupTransaction) => void) | undefined;
  onDuplicate?: ((transaction: GroupTransaction) => void) | undefined;
};

export type UseGroupOptions<T> = GroupOptionsBase<T> & IdOption<T>;

export type GroupPinchOptions = {
  frame: Frame;
  onChange: (frame: Frame) => void;
  onTransaction: (transaction: Transaction) => void;
  constraints?: Constraints | undefined;
  disabled: boolean;
  controller: PinchController;
};

export type UseGroupResult = Omit<UseFrameResult, 'frame'> & {
  frame: Frame | null;
  arrange: (rearrange: Rearrange) => void;
  getTransformerProps: () => { controller: FrameController };
  getPinchOptions: () => GroupPinchOptions;
};

function sameMembers(a: readonly GroupMember[], b: readonly GroupMember[]): boolean {
  return (
    a.length === b.length &&
    a.every(({ id, frame }, index) => {
      const other = b[index];
      return (
        id === other?.id &&
        Object.is(frame.x, other.frame.x) &&
        Object.is(frame.y, other.frame.y) &&
        Object.is(frame.width, other.frame.width) &&
        Object.is(frame.height, other.frame.height) &&
        Object.is(frame.rotation, other.frame.rotation) &&
        Boolean(frame.flipX) === Boolean(other.frame.flipX) &&
        Boolean(frame.flipY) === Boolean(other.frame.flipY) &&
        Object.is(frame.skewX, other.frame.skewX) &&
        Object.is(frame.skewY, other.frame.skewY)
      );
    })
  );
}

function sameConstraints(a: Constraints | undefined, b: Constraints | undefined): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

export function useGroup<T extends { id: string }>(
  options: GroupOptionsBase<T> & OptionalId<T>
): UseGroupResult;
export function useGroup<T>(
  options: GroupOptionsBase<T> & { getId: (item: T) => string }
): UseGroupResult;
export function useGroup<T>(options: UseGroupOptions<T>): UseGroupResult;
export function useGroup<T>(options: GroupOptionsBase<T> & OptionalId<T>): UseGroupResult {
  const {
    items,
    getFrame,
    getId,
    memberConstraints,
    nonUniformScale,
    onChange,
    onTransaction,
    onDuplicate,
    constraints: ownConstraints,
    ...frameOptions
  } = options;
  const members = useStable(groupMembers(items, getFrame, getId), sameMembers);

  const [{ live, settled, pinchedIds, from }, setState] = useState(IDLE_GROUP);
  const rotation = groupRotation(members, settled);
  const bounds = useMemo(() => boundsOfMembers(members, rotation), [members, rotation]);
  const frame = live ?? bounds;

  const { disabled: isDisabled } = frameOptions;
  const latest = useLatest({
    members,
    frame,
    onChange,
    onTransaction,
    onDuplicate,
    disabled: isDisabled,
  });
  const [{ own, pinch, arrange }] = useState(() =>
    createGroupController({
      members: () => latest.current.members,
      frame: () => latest.current.frame,
      options: () => latest.current,
      setState,
    })
  );

  const { drag: constraints, pinch: ownPinchConstraints } = useMemo(
    () =>
      constraintsOfGroup(from?.members ?? members, from?.group ?? frame, {
        constraints: ownConstraints,
        memberConstraints,
        nonUniformScale,
      }),
    [from, members, frame, ownConstraints, memberConstraints, nonUniformScale]
  );
  const pinchConstraints = useStable(ownPinchConstraints, sameConstraints);
  const disabled = isDisabled || frame === null;

  const { result, interrupt } = useInterruptibleFrame({
    ...frameOptions,
    ...(constraints ? { constraints } : {}),
    frame: frame ?? EMPTY_FRAME,
    disabled,
    onChange: own.change,
    onTransaction: own.transact,
    ...(onDuplicate ? { onDuplicate: own.duplicate } : {}),
  });

  const { cancel, transaction } = result;
  const ids = memberIds(members);
  useEffect(() => interrupt, [ids, interrupt]);

  const controller = useMemo<FrameController>(() => ({ ...result, frame }), [result, frame]);
  const getTransformerProps = useCallback(() => ({ controller }), [controller]);

  const pinchDisabled = disabled || (pinchedIds !== null && pinchedIds !== ids);
  const getPinchOptions = useCallback(
    (): GroupPinchOptions => ({
      frame: frame ?? EMPTY_FRAME,
      onChange: pinch.change,
      onTransaction: pinch.transact,
      ...(pinchConstraints ? { constraints: pinchConstraints } : {}),
      disabled: pinchDisabled,
      controller: { cancel, transaction },
    }),
    [frame, pinch, pinchConstraints, pinchDisabled, cancel, transaction]
  );

  return useMemo(
    () => ({ ...controller, arrange, getTransformerProps, getPinchOptions }),
    [controller, arrange, getTransformerProps, getPinchOptions]
  );
}
