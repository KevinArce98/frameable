import { applyToGroup, frameDelta, groupBounds, groupScaleIsExact } from 'frameable-core';
import { framesEqual, sharedRotation } from 'frameable-core/internal';
import type {
  Constraints,
  Frame,
  GroupMemberChange,
  GroupTransaction,
  Transaction,
  TransactionPhase,
} from 'frameable-core';
import { NO_MODIFIERS } from './events';
import { kindOfChange, withOptionalFieldsOf } from './frame';
import { idOf } from './identity';
import { createPendingWrite } from './pendingWrite';
import { nextTransactionId } from './transactionId';

export type GroupUpdate = { id: string; frame: Frame };

export type GroupMember = GroupUpdate;

export type NonUniformScale = 'lock' | 'approximate';

export type GroupState = {
  live: Frame | null;
  settled: { rotation: number; frames: Frame[] } | null;
  pinchedIds: string | null;
};

export type GroupChannel = {
  change: (frame: Frame) => void;
  transact: (transaction: Transaction) => void;
  duplicate: (transaction: Transaction) => void;
};

export type Rearrange = (frames: Frame[]) => readonly Frame[];

export type GroupInteractions = {
  own: GroupChannel;
  pinch: GroupChannel;
  arrange: (rearrange: Rearrange) => void;
};

type GroupHostOptions = {
  onChange: (updates: GroupUpdate[]) => void;
  onTransaction?: ((transaction: GroupTransaction) => void) | undefined;
  onDuplicate?: ((transaction: GroupTransaction) => void) | undefined;
  disabled?: boolean | undefined;
};

type GroupHost = {
  members: () => GroupMember[];
  frame: () => Frame | null;
  options: () => GroupHostOptions;
  setState: (state: GroupState) => void;
};

type Origin = {
  members: GroupMember[];
  group: Frame;
  dirty: boolean;
  replacedInitial: Frame | null;
};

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

function withFrames(
  members: readonly GroupMember[],
  frames: readonly (Frame | undefined)[]
): GroupMember[] {
  return members.map(({ id, frame }, index) => ({ id, frame: frames[index] ?? frame }));
}

function changesBetween(
  before: readonly GroupMember[],
  after: readonly GroupMember[]
): GroupMemberChange[] {
  return before.map(({ id, frame: initial }, index) => ({
    id,
    initial,
    frame: after[index]?.frame ?? initial,
  }));
}

function moveMembers(members: readonly GroupMember[], from: Frame, to: Frame): GroupMember[] {
  const frames = framesOf(members);
  return withFrames(members, from === to ? frames : applyToGroup(frames, from, to));
}

export function createGroupController({
  members: renderedMembers,
  frame: renderedFrame,
  options,
  setState,
}: GroupHost): GroupInteractions {
  let state = IDLE_GROUP;
  let interrupted: Origin | null = null;
  let isTransforming = false;
  const pendingWrite = createPendingWrite<
    GroupMember[],
    { members: GroupMember[]; group: Frame }
  >();

  const pending = () => pendingWrite.read(renderedMembers());
  const members = () => pending()?.members ?? renderedMembers();
  const currentFrame = () => pending()?.group ?? renderedFrame();

  const write = (changed: GroupMember[], group: Frame) => {
    pendingWrite.remember(renderedMembers(), { members: changed, group });
    options().onChange(changed);
  };

  const drivesWholeGroup = (current: readonly GroupMember[]) => {
    const [member, ...others] = current;
    const group = currentFrame();
    return Boolean(
      member && group && others.length === 0 && framesEqual(member.frame, group, SETTLE_EPSILON)
    );
  };

  const report = (changes: Partial<GroupState>) => {
    state = { ...state, ...changes };
    setState(state);
  };

  const createChannel = (isPinch: boolean): GroupChannel => {
    let origin: Origin | null = null;

    const inOrigin = (frame: Frame) => (origin?.replacedInitial === frame ? origin.group : frame);

    const change = (requested: Frame) => {
      const group = inOrigin(requested);
      if (!origin || (!origin.dirty && framesEqual(group, origin.group))) return;
      origin.dirty = true;
      report({ live: group });
      write(moveMembers(origin.members, origin.group, group), group);
    };

    const takesOverFrom = ({ initial, frame }: Transaction) =>
      frame !== initial && !framesEqual(frame, initial);

    const begin = (transaction: Transaction) => {
      const { initial, frame: group } = transaction;
      const takesOver = takesOverFrom(transaction);
      let startMembers = members();
      const resumesOwn = interrupted?.group === initial;
      const isForeign = isPinch && takesOver && !resumesOwn && !drivesWholeGroup(startMembers);
      const start = isForeign ? group : initial;
      if (interrupted && resumesOwn) startMembers = interrupted.members;
      else if (takesOver && !isForeign)
        startMembers = moveMembers(startMembers, currentFrame() ?? initial, initial);
      startMembers = startMembers.map(({ id, frame }) => ({
        id,
        frame: withOptionalFieldsOf(start, frame),
      }));
      interrupted = null;
      isTransforming = true;
      origin = {
        members: startMembers,
        group: start,
        dirty: takesOver,
        replacedInitial: isForeign ? initial : null,
      };
      if (isPinch) report({ pinchedIds: memberIds(startMembers) });
    };

    const transact = (transaction: Transaction) => {
      const { phase } = transaction;
      if (phase === 'start') begin(transaction);
      const current = origin;
      if (!current) return;
      const initial = inOrigin(transaction.initial);
      const group = inOrigin(transaction.frame);
      const moved = moveMembers(current.members, current.group, group);
      if (phase === 'end' || phase === 'cancel') {
        origin = null;
        isTransforming = false;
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
        initial,
        frame: group,
        delta: frameDelta(initial, group),
        members: changesBetween(current.members, moved),
      });
      if (phase === 'start' && origin === current && takesOverFrom(transaction)) change(group);
    };

    const duplicate = (transaction: Transaction) => {
      if (!origin) return;
      const moved = moveMembers(origin.members, origin.group, transaction.frame);
      options().onDuplicate?.({
        ...transaction,
        members: changesBetween(origin.members, moved),
      });
    };

    return { change, transact, duplicate };
  };

  const arrange = (rearrange: Rearrange) => {
    const current = members();
    const initial = currentFrame();
    if (!initial || isTransforming || options().disabled) return;
    const after = withFrames(current, rearrange(framesOf(current)));
    const before = current.map(({ id, frame }, index) => ({
      id,
      frame: withOptionalFieldsOf(after[index]?.frame ?? frame, frame),
    }));
    const changes = changesBetween(before, after);
    if (changes.every(change => framesEqual(change.initial, change.frame))) return;
    const id = nextTransactionId();
    const kind = kindOfChange(
      Object.assign({}, ...changes.map(change => frameDelta(change.initial, change.frame)))
    );
    const arranged = boundsOfMembers(after, groupRotation(after, state.settled)) ?? initial;
    const emit = (phase: TransactionPhase, frame: Frame, current: readonly GroupMember[]) =>
      options().onTransaction?.({
        id,
        kind,
        phase,
        initial,
        frame,
        delta: frameDelta(initial, frame),
        modifiers: NO_MODIFIERS,
        source: 'programmatic',
        members: changesBetween(before, current),
      } as GroupTransaction);
    emit('start', initial, before);
    write(after, arranged);
    emit('update', arranged, after);
    emit('end', arranged, after);
  };

  return { own: createChannel(false), pinch: createChannel(true), arrange };
}
