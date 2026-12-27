import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { alignFrames, center, useGroup } from '../src';
import type { Frame, GroupTransaction, GroupUpdate, UseGroupResult } from '../src';
import { nextFrame, phasesOf, pointer } from './helpers';

type Item = { id: string; frame: Frame };

const initial: Item[] = [
  { id: 'a', frame: { x: 0, y: 0, width: 100, height: 50, rotation: 0 } },
  { id: 'b', frame: { x: 200, y: 100, width: 60, height: 80, rotation: 0 } },
];

function Harness({
  start = initial,
  onTransaction,
  nonUniformScale,
  onDuplicate,
  disabled = false,
  expose,
}: {
  start?: Item[];
  onDuplicate?: (t: GroupTransaction) => void;
  disabled?: boolean;
  nonUniformScale?: 'lock' | 'approximate';
  onTransaction?: (t: GroupTransaction) => void;
  expose: (group: UseGroupResult, items: Item[], setItems: (items: Item[]) => void) => void;
}) {
  const [items, setItems] = useState(start);
  const group = useGroup({
    items,
    getFrame: item => item.frame,
    onChange: (updates: GroupUpdate[]) =>
      setItems(list =>
        list.map(item => {
          const update = updates.find(candidate => candidate.id === item.id);
          return update ? { ...item, frame: update.frame } : item;
        })
      ),
    ...(onTransaction ? { onTransaction } : {}),
    ...(nonUniformScale ? { nonUniformScale } : {}),
    ...(onDuplicate ? { onDuplicate } : {}),
    disabled,
  });
  expose(group, items, setItems);
  return (
    <div data-testid="root" {...group.getKeyboardProps()}>
      <div data-testid="drag" {...group.getDragProps()} />
    </div>
  );
}

function setup(
  props: {
    start?: Item[];
    onTransaction?: (t: GroupTransaction) => void;
    nonUniformScale?: 'lock' | 'approximate';
    onDuplicate?: (t: GroupTransaction) => void;
    disabled?: boolean;
  } = {}
) {
  const state = {} as {
    group: UseGroupResult;
    items: Item[];
    setItems: (items: Item[]) => void;
  };
  render(
    <Harness
      {...props}
      expose={(group, items, setItems) => {
        state.group = group;
        state.items = items;
        state.setItems = setItems;
      }}
    />
  );
  return { state, root: screen.getByTestId('root') };
}

describe('useGroup', () => {
  it('exposes the bounding frame of its items', () => {
    const { state } = setup();
    expect(state.group.frame).toEqual({ x: 0, y: 0, width: 260, height: 180, rotation: 0 });
  });

  it('has no frame for an empty selection', () => {
    const { state } = setup({ start: [] });
    expect(state.group.frame).toBeNull();
  });

  it('moves every member by a keyboard nudge and reports member changes', () => {
    const onTransaction = vi.fn();
    const { state, root } = setup({ onTransaction });
    fireEvent.keyDown(root, { key: 'ArrowRight' });
    fireEvent.keyUp(root, { key: 'ArrowRight' });
    expect(state.items.map(item => item.frame.x)).toEqual([1, 201]);
    const phases = onTransaction.mock.calls.map(([t]) => t.phase);
    expect(phases).toEqual(['start', 'update', 'end']);
    const end = onTransaction.mock.calls[2]![0] as GroupTransaction;
    expect(end.members.map(member => member.id)).toEqual(['a', 'b']);
    expect(end.members[0]!.initial.x).toBe(0);
    expect(end.members[0]!.frame.x).toBe(1);
  });

  it('adopts the rotation shared by every member', () => {
    const shared = initial.map(item => ({ ...item, frame: { ...item.frame, rotation: 30 } }));
    const { state } = setup({ start: shared });
    expect(state.group.frame!.rotation).toBeCloseTo(30, 6);
  });

  it('keeps the rotation of the group after a rotate transaction', () => {
    const { state, root } = setup();
    const pivot = center(state.group.frame!);
    for (let step = 0; step < 3; step += 1) {
      fireEvent.keyDown(root, { key: ']', ctrlKey: true, shiftKey: true });
    }
    expect(state.group.frame!.rotation).toBeCloseTo(45, 6);
    const next = center(state.group.frame!);
    expect(next.x).toBeCloseTo(pivot.x, 6);
    expect(next.y).toBeCloseTo(pivot.y, 6);
  });

  it('keeps what a held key did when its items change', () => {
    const onTransaction = vi.fn<(t: GroupTransaction) => void>();
    const { state, root } = setup({ onTransaction });
    fireEvent.keyDown(root, { key: 'ArrowRight' });
    act(() => state.setItems(state.items.slice(0, 1)));
    expect(onTransaction.mock.calls.map(([{ phase }]) => phase)).toEqual([
      'start',
      'update',
      'end',
    ]);
    expect(state.items.map(({ frame }) => frame.x)).toEqual([1]);
  });

  it('falls back to an unrotated frame when the items change outside the group', () => {
    const mixed: Item[] = [initial[0]!, { id: 'b', frame: { ...initial[1]!.frame, rotation: 20 } }];
    const { state, root } = setup({ start: mixed });
    fireEvent.keyDown(root, { key: ']', ctrlKey: true, shiftKey: true });
    fireEvent.keyUp(root, { key: ']' });
    expect(state.group.frame!.rotation).toBeCloseTo(15, 6);
    act(() => {
      state.setItems(
        state.items.map(item =>
          item.id === 'a' ? { ...item, frame: { ...item.frame, x: item.frame.x + 50 } } : item
        )
      );
    });
    expect(state.group.frame!.rotation).toBe(0);
  });

  it('ignores key events that come from nested controls', () => {
    const onTransaction = vi.fn();
    render(<Harness onTransaction={onTransaction} expose={() => undefined} />);
    const root = screen.getByTestId('root');
    const input = document.createElement('input');
    root.appendChild(input);
    act(() => {
      fireEvent.keyDown(input, { key: 'ArrowRight' });
    });
    expect(onTransaction).not.toHaveBeenCalled();
  });

  it('moves every member with a pointer drag', () => {
    const { state } = setup();
    const drag = screen.getByTestId('drag');
    fireEvent.pointerDown(drag, pointer(0, 0));
    fireEvent.pointerUp(drag, pointer(30, 10));
    expect(state.items.map(item => [item.frame.x, item.frame.y])).toEqual([
      [30, 10],
      [230, 110],
    ]);
  });

  it('does not rewrite members on a click without movement', () => {
    const onTransaction = vi.fn();
    const { state } = setup({ onTransaction });
    const before = state.items;
    const drag = screen.getByTestId('drag');
    fireEvent.pointerDown(drag, pointer(5, 5));
    fireEvent.pointerUp(drag, pointer(5, 5));
    expect(state.items).toBe(before);
  });

  it('does not rewrite members when the pointer barely moves', () => {
    const { state } = setup();
    const before = state.items;
    const drag = screen.getByTestId('drag');
    fireEvent.pointerDown(drag, pointer(5, 5));
    fireEvent.pointerUp(drag, pointer(7, 5));
    expect(state.items).toBe(before);
  });

  it('restores the original members when the drag is cancelled', async () => {
    const { state } = setup();
    const before = state.items.map(item => item.frame);
    const drag = screen.getByTestId('drag');
    fireEvent.pointerDown(drag, pointer(0, 0));
    fireEvent.pointerMove(drag, pointer(40, 40));
    await nextFrame();
    expect(state.items.map(item => item.frame)).toEqual(
      before.map(frame => ({ ...frame, x: frame.x + 40, y: frame.y + 40 }))
    );
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(state.items.map(item => item.frame)).toEqual(before);
  });

  describe('keyboard mode', () => {
    const xs = (items: Item[]) => items.map(item => item.frame.x);

    it('moves every member in one transaction, even before React renders', () => {
      const onTransaction = vi.fn<(t: GroupTransaction) => void>();
      const { state, root } = setup({ onTransaction });
      fireEvent.keyDown(root, { key: 'Enter' });
      expect(state.group.isActive).toBe(true);
      act(() => {
        fireEvent.keyDown(root, { key: 'ArrowRight' });
        fireEvent.keyDown(root, { key: 'ArrowRight', shiftKey: true });
      });
      fireEvent.keyDown(root, { key: 'ArrowRight' });
      expect(xs(state.items)).toEqual([12, 212]);
      expect(state.group.frame?.x).toBe(12);
      fireEvent.keyDown(root, { key: 'Enter' });
      const all = onTransaction.mock.calls.map(([t]) => t);
      expect(all.map(t => t.phase)).toEqual(['start', 'update', 'update', 'update', 'end']);
      expect(new Set(all.map(t => t.id)).size).toBe(1);
      expect(all.at(-1)?.members.map(member => [member.initial.x, member.frame.x])).toEqual([
        [0, 12],
        [200, 212],
      ]);
      expect(state.group.isActive).toBe(false);
    });

    it('keeps the rotation of the group between keys and after it ends', () => {
      const { state, root } = setup();
      fireEvent.keyDown(root, { key: 'Enter' });
      for (let step = 0; step < 3; step += 1) {
        fireEvent.keyDown(root, { key: ']', ctrlKey: true, shiftKey: true });
      }
      expect(state.group.frame?.rotation).toBeCloseTo(45, 6);
      expect(state.group.isActive).toBe(true);
      fireEvent.keyDown(root, { key: 'Enter' });
      expect(state.group.frame?.rotation).toBeCloseTo(45, 6);
    });

    it('restores every member with Escape', () => {
      const { state, root } = setup();
      fireEvent.keyDown(root, { key: 'Enter' });
      fireEvent.keyDown(root, { key: 'ArrowRight' });
      fireEvent.keyDown(root, { key: 'ArrowRight', altKey: true });
      fireEvent.keyDown(root, { key: 'Escape' });
      expect(state.items.map(item => item.frame)).toEqual(initial.map(item => item.frame));
    });

    it('cancels when the items change', () => {
      const onTransaction = vi.fn<(t: GroupTransaction) => void>();
      const { state, root } = setup({ onTransaction });
      fireEvent.keyDown(root, { key: 'Enter' });
      act(() => state.setItems(state.items.slice(0, 1)));
      expect(onTransaction.mock.calls.map(([t]) => t.phase)).toEqual(['start', 'cancel']);
    });

    it('drags from the nudged members when the pointer takes over', () => {
      const { state, root } = setup();
      const drag = screen.getByTestId('drag');
      fireEvent.keyDown(root, { key: 'Enter' });
      fireEvent.keyDown(root, { key: 'ArrowRight' });
      expect(state.group.isActive).toBe(true);
      fireEvent.pointerDown(drag, pointer(0, 0));
      fireEvent.pointerUp(drag, pointer(30, 0));
      expect(xs(state.items)).toEqual([31, 231]);
    });
  });

  describe('interrupted drags', () => {
    const startDrag = async (onTransaction: (t: GroupTransaction) => void) => {
      const onUpdates = vi.fn();
      function Probe({ items, disabled }: { items: Item[]; disabled: boolean }) {
        const group = useGroup({
          items,
          getFrame: item => item.frame,
          onChange: onUpdates,
          onTransaction,
          disabled,
        });
        return <div data-testid="probe" {...group.getDragProps()} />;
      }
      const view = render(<Probe items={initial} disabled={false} />);
      const probe = screen.getByTestId('probe');
      fireEvent.pointerDown(probe, pointer(0, 0));
      fireEvent.pointerMove(probe, pointer(30, 10));
      await nextFrame();
      return {
        unmount: view.unmount,
        update: (items: Item[], disabled: boolean) =>
          view.rerender(<Probe items={items} disabled={disabled} />),
        lastXs: () => onUpdates.mock.lastCall?.[0].map((update: GroupUpdate) => update.frame.x),
      };
    };

    it.each<[string, (drag: Awaited<ReturnType<typeof startDrag>>) => void]>([
      ['it unmounts', drag => drag.unmount()],
      ['it becomes disabled', drag => drag.update(initial, true)],
      ['its items change', drag => drag.update(initial.slice(0, 1), false)],
      ['its items are emptied', drag => drag.update([], false)],
    ])('cancels exactly once when %s', async (_name, interrupt) => {
      const onTransaction = vi.fn();
      const drag = await startDrag(onTransaction);
      expect(drag.lastXs()).toEqual([30, 230]);
      interrupt(drag);
      expect(onTransaction.mock.calls.map(([t]) => t.phase)).toEqual(['start', 'update', 'cancel']);
      expect(drag.lastXs()).toEqual([0, 200]);
    });

    it('goes on when its items come in another order', async () => {
      const onTransaction = vi.fn();
      const drag = await startDrag(onTransaction);
      drag.update([...initial].reverse(), false);
      const probe = screen.getByTestId('probe');
      fireEvent.pointerMove(probe, pointer(50, 10));
      fireEvent.pointerUp(probe, pointer(50, 10));
      expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'end']);
      expect(drag.lastXs()).toEqual([50, 250]);
    });
  });

  describe('identity', () => {
    const renderResults = (first: Item[], second: Item[]) => {
      const results: UseGroupResult[] = [];
      function Probe({ items }: { items: Item[] }) {
        const group = useGroup({
          items: items.map(item => ({ ...item, frame: { ...item.frame } })),
          getFrame: item => item.frame,
          onChange: () => undefined,
          constraints: { operations: ['move'] },
        });
        results.push(group);
        return null;
      }
      const { rerender } = render(<Probe items={first} />);
      results.splice(0, results.length - 1);
      rerender(<Probe items={second} />);
      return results;
    };
    const single = (x: number): Item[] => [{ id: 'a', frame: { ...initial[0]!.frame, x } }];

    it('keeps the result while ids and frame values are unchanged', () => {
      const results = renderResults(initial, initial);
      expect(results.length).toBeGreaterThan(1);
      expect(results[0]?.operations).toEqual(['move']);
      expect(new Set(results).size).toBe(1);
    });

    it('follows a changed frame value', () => {
      const results = renderResults(single(0), single(5));
      expect(results[0]?.frame?.x).toBe(0);
      expect(results.at(-1)?.frame?.x).toBe(5);
    });

    it('does not loop when a frame holds NaN', () => {
      const results = renderResults(single(NaN), single(NaN));
      expect(results.at(-1)?.frame?.x).toBeNaN();
    });
  });

  describe('non-uniform scale', () => {
    const turned: Item[] = [
      { id: 'a', frame: { x: 0, y: 0, width: 100, height: 50, rotation: 0 } },
      { id: 'b', frame: { x: 200, y: 100, width: 60, height: 80, rotation: 20 } },
    ];
    const resizeFromKeyboard = (root: HTMLElement) =>
      fireEvent.keyDown(root, { key: 'ArrowRight', altKey: true });

    it('keeps the group ratio while a member is turned off the group axes', () => {
      const { state, root } = setup({ start: turned });
      const before = state.group.frame!;
      resizeFromKeyboard(root);
      const after = state.group.frame!;
      expect(after.width).toBeGreaterThan(before.width);
      expect(after.width / after.height).toBeCloseTo(before.width / before.height, 6);
    });

    it('lets the group stretch when asked to approximate', () => {
      const { state, root } = setup({ start: turned, nonUniformScale: 'approximate' });
      const before = state.group.frame!;
      resizeFromKeyboard(root);
      const after = state.group.frame!;
      expect(after.width).toBeGreaterThan(before.width);
      expect(after.width / after.height).not.toBeCloseTo(before.width / before.height, 3);
    });

    it('stretches freely when the members share the group rotation', () => {
      const shared = turned.map(item => ({ ...item, frame: { ...item.frame, rotation: 20 } }));
      const { state, root } = setup({ start: shared });
      const before = state.group.frame!;
      expect(before.rotation).toBeCloseTo(20, 6);
      resizeFromKeyboard(root);
      const after = state.group.frame!;
      expect(after.width).toBeGreaterThan(before.width);
      expect(after.width / after.height).not.toBeCloseTo(before.width / before.height, 3);
    });
  });
});

describe('useGroup beyond dragging', () => {
  it('arranges its items in one programmatic transaction', () => {
    const onTransaction = vi.fn<(t: GroupTransaction) => void>();
    const { state } = setup({ onTransaction });
    const { arrange } = state.group;
    act(() => arrange(frames => alignFrames(frames, 'left')));
    expect(state.items.map(({ frame }) => frame.x)).toEqual([0, 0]);
    expect(state.group.frame).toEqual({ x: 0, y: 0, width: 100, height: 180, rotation: 0 });
    expect(onTransaction.mock.calls.map(([t]) => [t.phase, t.source])).toEqual([
      ['start', 'programmatic'],
      ['update', 'programmatic'],
      ['end', 'programmatic'],
    ]);
    expect(state.group.arrange).toBe(arrange);
  });

  it('transforms as a whole', () => {
    const { state } = setup();
    act(() => state.group.transform({ x: 20 }));
    expect(state.items.map(({ frame }) => frame.x)).toEqual([20, 220]);
  });

  it('neither transforms nor arranges while it is disabled', () => {
    const { state } = setup({ disabled: true });
    act(() => {
      state.group.transform({ x: 20 });
      state.group.arrange(frames => alignFrames(frames, 'left'));
    });
    expect(state.items).toEqual(initial);
  });

  it('reports a duplicate with the frames of its items', () => {
    const onDuplicate = vi.fn<(t: GroupTransaction) => void>();
    setup({ onDuplicate });
    const drag = screen.getByTestId('drag');
    fireEvent.pointerDown(drag, { ...pointer(0, 0), altKey: true });
    fireEvent.pointerUp(drag, { ...pointer(30, 0), altKey: true });
    expect(onDuplicate).toHaveBeenCalledOnce();
    const members = onDuplicate.mock.lastCall?.[0].members;
    expect(members?.map(({ id, initial: { x }, frame }) => [id, x, frame.x])).toEqual([
      ['a', 0, 30],
      ['b', 200, 230],
    ]);
  });

  it('follows a flip of an item made by the app', () => {
    const { state } = setup();
    act(() =>
      state.setItems(
        state.items.map(({ id, frame }) => ({
          id,
          frame: { ...frame, flipX: true, x: frame.x + 5 },
        }))
      )
    );
    act(() => state.group.transform({ x: 0 }));
    expect(state.items.map(({ frame }) => [frame.x, frame.flipX])).toEqual([
      [0, true],
      [200, true],
    ]);
  });
});

describe('the limits of the members', () => {
  function Pair({ minWidth, ids = ['a', 'b'] }: { minWidth: number; ids?: string[] }) {
    const [items, setItems] = useState(initial);
    const group = useGroup({
      items: items.filter(({ id }) => ids.includes(id)),
      getFrame: item => item.frame,
      onChange: updates =>
        setItems(list => list.map(item => updates.find(({ id }) => id === item.id) ?? item)),
      memberConstraints: { minWidth },
    });
    return (
      <div {...group.getHandleProps('e')} data-testid="handle">
        {items.map(({ frame }) => Math.round(frame.width)).join()}
      </div>
    );
  }

  const dragTo = async (handle: HTMLElement, x: number) => {
    fireEvent.pointerMove(handle, pointer(x, 0));
    await nextFrame();
    return handle.textContent;
  };

  it('take a member that started too small back to its size', async () => {
    render(<Pair minWidth={200} />);
    const handle = screen.getByTestId('handle');
    fireEvent.pointerDown(handle, pointer(0, 0));
    expect(await dragTo(handle, 130)).toBe('150,90');
    expect(await dragTo(handle, -60)).toBe('100,60');
    fireEvent.pointerUp(handle, pointer(-60, 0));
  });

  it('stay the ones of the start until the drag ends', async () => {
    const { rerender } = render(<Pair minWidth={30} />);
    const handle = screen.getByTestId('handle');
    fireEvent.pointerDown(handle, pointer(0, 0));
    expect(await dragTo(handle, 130)).toBe('150,90');
    expect(await dragTo(handle, -1000)).toBe('50,30');
    fireEvent.pointerUp(handle, pointer(-1000, 0));
    rerender(<Pair minWidth={30} ids={['a']} />);
    fireEvent.pointerDown(handle, pointer(0, 0));
    expect(await dragTo(handle, -1000)).toBe('30,30');
    fireEvent.pointerUp(handle, pointer(-1000, 0));
  });
});

it('stops before a member gets smaller than it may be, also in a pinch', () => {
  const results: UseGroupResult[] = [];
  function Pair() {
    const [items, setItems] = useState(initial);
    const group = useGroup({
      items,
      getFrame: item => item.frame,
      onChange: updates =>
        setItems(list => list.map(item => updates.find(({ id }) => id === item.id) ?? item)),
      memberConstraints: { minWidth: 30, minHeight: 30 },
    });
    results.push(group);
    return <output>{items.map(({ frame }) => frame.width).join()}</output>;
  }
  render(<Pair />);
  const { minWidth, minHeight } = results.at(-1)?.getPinchOptions().constraints ?? {};
  expect({ minWidth, minHeight }).toEqual({ minWidth: 130, minHeight: 108 });
  act(() => results.at(-1)?.transform({ width: 1 }, { constrain: true }));
  expect(screen.getByText('50,30')).not.toBeNull();
});
