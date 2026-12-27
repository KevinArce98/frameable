import { describe, expect, it, vi } from 'vitest';
import { alignFrames } from 'frameable-core';
import type { Frame, Transaction } from 'frameable-core';
import { boundsOfMembers, createGroupController, groupRotation, memberIds } from '../src';
import type { GroupMember, GroupState, GroupTransaction } from '../src';

const members: GroupMember[] = [
  { id: 'a', frame: { x: 0, y: 0, width: 100, height: 50, rotation: 0 } },
  { id: 'b', frame: { x: 200, y: 100, width: 60, height: 80, rotation: 15 } },
];
const group = boundsOfMembers(members, 0) as Frame;
const moved: Frame = { ...group, x: group.x + 33.3 };

const transaction = (overrides: Partial<Transaction>) =>
  ({
    id: 't',
    kind: 'move',
    phase: 'start',
    initial: group,
    frame: group,
    delta: {},
    modifiers: { shift: false, alt: false, meta: false, ctrl: false },
    source: 'pointer',
    ...overrides,
  }) as Transaction;

function setup({ disabled = false } = {}) {
  let current = members;
  const states: GroupState[] = [];
  const onChange = vi.fn((updates: GroupMember[]) => {
    current = updates;
  });
  const onTransaction = vi.fn<(transaction: GroupTransaction) => void>();
  const onDuplicate = vi.fn<(transaction: GroupTransaction) => void>();
  const controller = createGroupController({
    members: () => current,
    frame: () => states.at(-1)?.live ?? group,
    options: () => ({ onChange, onTransaction, onDuplicate, disabled }),
    setState: state => states.push(state),
  });
  return { ...controller, states, onChange, onTransaction, onDuplicate, current: () => current };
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
    expect(states.at(-1)?.settled?.members.map(({ frame }) => frame)).toEqual(
      current().map(({ frame }) => frame)
    );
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

describe('arrange', () => {
  it('changes each member on its own in one programmatic transaction', () => {
    const { arrange, onChange, onTransaction, current } = setup();
    arrange(frames => alignFrames(frames, 'left'));
    expect(onChange).toHaveBeenCalledOnce();
    expect(current()[0]).toEqual(members[0]);
    expect(current()[1]?.frame.x).toBeLessThan(20);
    expect(onTransaction.mock.calls.map(([{ phase }]) => phase)).toEqual([
      'start',
      'update',
      'end',
    ]);
    const end = onTransaction.mock.lastCall?.[0];
    expect(end).toMatchObject({ kind: 'move', source: 'programmatic', initial: group });
    expect(end?.frame.width).toBeLessThan(group.width);
    expect(end?.members[1]).toEqual({
      id: 'b',
      initial: members[1]?.frame,
      frame: current()[1]?.frame,
    });
  });

  it('names the transaction after the largest change', () => {
    const { arrange, onTransaction } = setup();
    arrange(frames => frames.map(frame => ({ ...frame, rotation: 40 })));
    expect(onTransaction.mock.lastCall?.[0].kind).toBe('rotate');
    arrange(frames => frames.map(frame => ({ ...frame, x: 5, width: 40 })));
    expect(onTransaction.mock.lastCall?.[0].kind).toBe('resize');
  });

  it('does nothing without a change, during an interaction or when disabled', () => {
    const { arrange, own, onChange, onTransaction } = setup();
    arrange(frames => frames);
    expect(onTransaction).not.toHaveBeenCalled();
    own.transact(transaction({}));
    arrange(frames => alignFrames(frames, 'left'));
    expect(onChange).not.toHaveBeenCalled();
    const locked = setup({ disabled: true });
    locked.arrange(frames => alignFrames(frames, 'left'));
    expect(locked.onChange).not.toHaveBeenCalled();
  });
});

it('reports a duplicate with the frames of every member', () => {
  const { own, onDuplicate } = setup();
  own.duplicate(transaction({ phase: 'end', frame: moved }));
  expect(onDuplicate).not.toHaveBeenCalled();
  own.transact(transaction({}));
  own.duplicate(transaction({ phase: 'end', frame: moved, duplicate: true }));
  const { members: copies } = onDuplicate.mock.lastCall?.[0] ?? {};
  expect(copies?.map(({ initial }) => initial)).toEqual(members.map(({ frame }) => frame));
  expect(copies?.[0]?.frame.x).toBeCloseTo(33.3, 9);
});

describe('optional fields of the members', () => {
  it.each([
    { kind: 'skew', fields: { skewX: 0, skewY: 0 } },
    { kind: 'resize', fields: { flipX: false, flipY: false } },
  ] as const)('are explicit in a $kind that can change them', ({ kind, fields }) => {
    const { own, onTransaction } = setup();
    const initial = { ...group, ...fields };
    own.transact(transaction({ kind, initial, frame: initial }));
    for (const { initial: member } of onTransaction.mock.lastCall?.[0].members ?? [])
      expect(member).toMatchObject(fields);
  });

  it('stay out of a move', () => {
    const { own, onTransaction } = setup();
    own.transact(transaction({}));
    expect(onTransaction.mock.lastCall?.[0].members.map(({ initial }) => initial)).toEqual(
      members.map(({ frame }) => frame)
    );
  });

  it('are explicit when the members are skewed from code', () => {
    const { arrange, onTransaction } = setup();
    arrange(frames => frames.map(frame => ({ ...frame, skewX: 12 })));
    expect(onTransaction.mock.lastCall?.[0]).toMatchObject({
      kind: 'skew',
      members: members.map(() => ({
        initial: { skewX: 0, skewY: 0 },
        frame: { skewX: 12 },
      })),
    });
  });
});

describe('the box of a group', () => {
  it('keeps its rotation when the same items come in another order', () => {
    const settled = { rotation: 30, members };
    expect(groupRotation(members, settled)).toBe(30);
    expect(groupRotation([...members].reverse(), settled)).toBe(30);
    expect(memberIds(members)).toBe(memberIds([...members].reverse()));
    const [first, second] = members;
    if (!first || !second) throw new Error('The group needs two members');
    const changed = [first, { ...second, frame: { ...second.frame, x: 1 } }];
    expect(groupRotation(changed, settled)).toBe(0);
  });

  it('stays in the pinch when a transaction of its own ends meanwhile', () => {
    const { own, pinch, arrange, states, onChange } = setup();
    own.transact(transaction({}));
    pinch.transact(transaction({ kind: 'pinch' }));
    pinch.change(moved);
    own.transact(transaction({ phase: 'end' }));
    expect(states.at(-1)).toMatchObject({ live: moved, from: { members, group } });
    onChange.mockClear();
    arrange(frames => alignFrames(frames, 'left'));
    expect(onChange).not.toHaveBeenCalled();
    pinch.transact(transaction({ kind: 'pinch', phase: 'end', frame: moved }));
    expect(states.at(-1)).toMatchObject({ live: null, from: null });
    arrange(frames => alignFrames(frames, 'left'));
    expect(onChange).toHaveBeenCalledOnce();
  });
});

it('hands the app frames of its own, so that changing them leaves the past alone', () => {
  const { own, onChange, onTransaction } = setup();
  own.transact(transaction({}));
  own.change(moved);
  const [updates = []] = onChange.mock.lastCall ?? [];
  own.transact(transaction({ phase: 'end', frame: moved }));
  const [end] = onTransaction.mock.lastCall ?? [];
  const before = structuredClone(end?.members);
  for (const { frame } of updates) frame.x += 1000;
  expect(end?.members).toEqual(before);
});
