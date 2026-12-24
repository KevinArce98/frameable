import {
  applyToGroup,
  framesEqual,
  groupBounds,
  groupScaleIsExact,
  sharedRotation,
} from 'frameable-core';
import type { Constraints, Frame, Transaction } from 'frameable-core';
import { withSkewFields } from './frame';
import { idOf } from './identity';

export type GroupUpdate = { id: string; frame: Frame };

export type GroupMember = GroupUpdate;

export type GroupMemberChange = { id: string; initial: Frame; frame: Frame };

export type GroupTransaction = Transaction & { members: GroupMemberChange[] };

export type NonUniformScale = 'lock' | 'approximate';

export type GroupState = {
  live: Frame | null;
  settled: { rotation: number; frames: Frame[] } | null;
  pinchedIds: string | null;
};

export type GroupChannel = {
  change: (frame: Frame) => void;
  transact: (transaction: Transaction) => void;
};

export type GroupInteractions = { own: GroupChannel; pinch: GroupChannel };

type GroupHost = {
  members: () => GroupMember[];
  frame: () => Frame | null;
  options: () => {
    onChange: (updates: GroupUpdate[]) => void;
    onTransaction?: ((transaction: GroupTransaction) => void) | undefined;
  };
  setState: (state: GroupState) => void;
};

type Origin = { members: GroupMember[]; group: Frame; dirty: boolean };

export const IDLE_GROUP: GroupState = { live: null, settled: null, pinchedIds: null };

const SETTLE_EPSILON = 1e-6;

const framesOf = (members: readonly GroupMember[]) => members.map(member => member.frame);

export function groupMembers<T>(
  items: readonly T[],
  getFrame: (item: T) => Frame,
  getId: ((item: T) => string) | undefined
): GroupMember[] {
  return items.map(item => ({ id: idOf(item, getId), frame: getFrame(item) }));
}

export function memberIds(members: readonly GroupMember[]): string {
  return members.map(member => member.id).join('\u0000');
}

export function groupRotation(
  members: readonly GroupMember[],
  settled: GroupState['settled']
): number {
  const isSettled =
    settled?.frames.length === members.length &&
    settled.frames.every((frame, index) => {
      const member = members[index];
      return member !== undefined && framesEqual(member.frame, frame, SETTLE_EPSILON);
    });
  return isSettled ? settled.rotation : sharedRotation(framesOf(members));
}

export function boundsOfMembers(members: readonly GroupMember[], rotation: number): Frame | null {
  return groupBounds(framesOf(members), rotation);
}

export function needsLockedRatio(
  members: readonly GroupMember[],
  bounds: Frame | null,
  nonUniformScale: NonUniformScale = 'lock'
): boolean {
  return (
    nonUniformScale === 'lock' && bounds !== null && !groupScaleIsExact(framesOf(members), bounds)
  );
}

export function withLockedRatio(constraints: Constraints | undefined): Constraints {
  return { ...constraints, aspectRatio: constraints?.aspectRatio ?? 'preserve' };
}

function moveMembers(members: readonly GroupMember[], from: Frame, to: Frame): GroupMember[] {
  const frames = framesOf(members);
  const moved = from === to ? frames : applyToGroup(frames, from, to);
  return members.map(({ id, frame }, index) => ({ id, frame: moved[index] ?? frame }));
}

export function createGroupController({
  members,
  frame: currentFrame,
  options,
  setState,
}: GroupHost): GroupInteractions {
  let state = IDLE_GROUP;
  let interrupted: Origin | null = null;

  const report = (changes: Partial<GroupState>) => {
    state = { ...state, ...changes };
    setState(state);
  };

  const createChannel = (isPinch: boolean): GroupChannel => {
    let origin: Origin | null = null;

    const change = (group: Frame) => {
      if (!origin || (!origin.dirty && framesEqual(group, origin.group))) return;
      origin.dirty = true;
      report({ live: group });
      options().onChange(moveMembers(origin.members, origin.group, group));
    };

    const begin = ({ kind, initial, frame: group }: Transaction) => {
      const takesOver = group !== initial && !framesEqual(group, initial);
      let startMembers = members();
      if (interrupted?.group === initial) startMembers = interrupted.members;
      else if (takesOver)
        startMembers = moveMembers(startMembers, currentFrame() ?? initial, initial);
      if (kind === 'skew')
        startMembers = startMembers.map(({ id, frame }) => ({ id, frame: withSkewFields(frame) }));
      interrupted = null;
      origin = { members: startMembers, group: initial, dirty: takesOver };
      if (isPinch) report({ pinchedIds: memberIds(startMembers) });
      if (takesOver) change(group);
    };

    const transact = (transaction: Transaction) => {
      const { phase, frame: group } = transaction;
      if (phase === 'start') begin(transaction);
      const current = origin;
      if (!current) return;
      const moved = moveMembers(current.members, current.group, group);
      if (phase === 'end' || phase === 'cancel') {
        origin = null;
        if (phase === 'cancel') interrupted = current;
        report({
          live: null,
          ...(isPinch ? { pinchedIds: null } : {}),
          ...(phase === 'end' && current.dirty
            ? { settled: { rotation: group.rotation, frames: framesOf(moved) } }
            : {}),
        });
      }
      options().onTransaction?.({
        ...transaction,
        members: current.members.map(({ id, frame: initial }, index) => ({
          id,
          initial,
          frame: moved[index]?.frame ?? initial,
        })),
      });
    };

    return { change, transact };
  };

  return { own: createChannel(false), pinch: createChannel(true) };
}
