import { describe, expect, it, vi } from 'vitest';
import type { Frame, Transaction } from 'frameable-core';
import { boundsOfMembers, createGroupController } from '../src';
import type { GroupMember, GroupState, GroupTransaction } from '../src';

const members: GroupMember[] = [
  { id: 'a', frame: { x: 0, y: 0, width: 100, height: 50, rotation: 0 } },
  { id: 'b', frame: { x: 200, y: 100, width: 60, height: 80, rotation: 15 } },
];
const group = boundsOfMembers(members, 0) as Frame;
const moved: Frame = { ...group, x: group.x + 33.3 };

const transaction = (overrides: Partial<Transaction>): Transaction => ({
  id: 't',
  kind: 'move',
  phase: 'start',
  initial: group,
  frame: group,
  delta: {},
  modifiers: { shift: false, alt: false, meta: false, ctrl: false },
  source: 'pointer',
  ...overrides,
});

function setup() {
  let current = members;
  const states: GroupState[] = [];
  const onChange = vi.fn((updates: GroupMember[]) => {
    current = updates;
  });
  const onTransaction = vi.fn<(transaction: GroupTransaction) => void>();
  const controller = createGroupController({
    members: () => current,
    frame: () => states.at(-1)?.live ?? group,
    options: () => ({ onChange, onTransaction }),
    setState: state => states.push(state),
  });
  return { ...controller, states, onChange, onTransaction, current: () => current };
}

describe('createGroupController', () => {
  it('skips changes without a transaction and clicks without a movement', () => {
    const { own, onChange } = setup();
    own.change(moved);
    own.transact(transaction({}));
    own.change(group);
    own.transact(transaction({ phase: 'end' }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('settles on the frames of the last change', () => {
    const { own, states, current } = setup();
    own.transact(transaction({}));
    own.change(moved);
    own.transact(transaction({ phase: 'end', frame: moved }));
    expect(states.at(-1)?.live).toBeNull();
    expect(states.at(-1)?.settled?.frames).toEqual(current().map(({ frame }) => frame));
  });

  it('writes the skew of every member when a group skew is cancelled', () => {
    const { own, current } = setup();
    const initial: Frame = { ...group, skewX: 0, skewY: 0 };
    const kind = 'skew';
    own.transact(transaction({ kind, initial, frame: initial }));
    own.change({ ...initial, skewX: 20 });
    expect(current().every(({ frame }) => frame.skewX !== 0)).toBe(true);
    own.change(initial);
    own.transact(transaction({ kind, phase: 'cancel', initial, frame: initial }));
    expect(current()).toEqual(
      members.map(({ id, frame }) => ({ id, frame: { ...frame, skewX: 0, skewY: 0 } }))
    );
  });

  it('hands an interrupted drag over to a pinch without losing its origin', () => {
    const { own, pinch, onTransaction, current } = setup();
    own.transact(transaction({}));
    own.change(moved);
    own.change(group);
    own.transact(transaction({ phase: 'cancel' }));
    pinch.change(moved);
    pinch.transact(transaction({ kind: 'pinch', frame: moved }));
    expect(current()[0]?.frame.x).toBeCloseTo(33.3, 9);
    expect(onTransaction.mock.lastCall?.[0].members.map(({ initial }) => initial)).toEqual(
      members.map(({ frame }) => frame)
    );
    pinch.change(group);
    pinch.transact(transaction({ kind: 'pinch', phase: 'cancel' }));
    expect(current()).toEqual(members);
  });

  it('tells which members a live pinch transforms', () => {
    const { pinch, states } = setup();
    pinch.transact(transaction({ kind: 'pinch' }));
    expect(states.at(-1)?.pinchedIds).toBe(['a', 'b'].join('\u0000'));
    pinch.transact(transaction({ kind: 'pinch', phase: 'end' }));
    expect(states.at(-1)?.pinchedIds).toBeNull();
  });
});
