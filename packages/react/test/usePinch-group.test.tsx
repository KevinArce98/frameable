import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  Surface,
  groupBounds,
  useAnnouncer,
  useFrame,
  useGroup,
  usePinch,
  useSelection,
} from '../src';
import type {
  Constraints,
  Frame,
  GroupTransaction,
  GroupUpdate,
  PinchController,
  UseGroupResult,
} from '../src';

type Item = { id: string; frame: Frame };

const initial: Item[] = [
  { id: 'a', frame: { x: 100, y: 100, width: 40, height: 40, rotation: 0 } },
  { id: 'b', frame: { x: 160, y: 160, width: 40, height: 40, rotation: 20 } },
  { id: 'c', frame: { x: 400, y: 400, width: 40, height: 40, rotation: 0 } },
];

const framesOf = (items: readonly Item[]) => items.map(item => item.frame);
const pairBounds = groupBounds(framesOf(initial.slice(0, 2))) as Frame;

type EditorProps = {
  initialSelected?: string[];
  constraints?: Constraints;
  disabled?: boolean;
  onUpdates?: (updates: GroupUpdate[]) => void;
  onTransaction?: (transaction: GroupTransaction) => void;
};

type Snapshot = {
  group: UseGroupResult;
  items: Item[];
  isPinching: boolean;
  setSelected: (ids: string[]) => void;
};

const rendered: Snapshot[] = [];
const latest = () => rendered.at(-1) as Snapshot;

function Editor({
  initialSelected = ['a', 'b'],
  constraints,
  disabled = false,
  onUpdates,
  onTransaction,
}: EditorProps) {
  const [items, setItems] = useState(initial);
  const [selected, setSelected] = useState(initialSelected);
  const selection = useSelection({
    items,
    selected,
    onChange: setSelected,
    getFrame: item => item.frame,
  });
  const announcer = useAnnouncer();
  const group = useGroup({
    items: items.filter(item => selected.includes(item.id)),
    getFrame: item => item.frame,
    disabled,
    ...(constraints ? { constraints } : {}),
    onChange: updates => {
      setItems(list => list.map(item => updates.find(update => update.id === item.id) ?? item));
      onUpdates?.(updates);
    },
    onTransaction: transaction => {
      announcer.onTransaction(transaction);
      onTransaction?.(transaction);
    },
  });
  const pinch = usePinch({ ...group.getPinchOptions(), controller: [group, selection] });
  rendered.push({ group, items, isPinching: pinch.isActive, setSelected });
  return (
    <div data-testid="wrapper" {...pinch.getPinchProps()}>
      <div data-testid="surface" {...selection.getSurfaceProps()}>
        {items.map(item => (
          <div key={item.id} data-testid={item.id} {...selection.getItemProps(item.id)}>
            <i
              data-testid={`grip-${item.id}`}
              {...(selected.includes(item.id) ? group.getDragProps() : {})}
            />
          </div>
        ))}
      </div>
      <span data-testid="ids">{selected.join()}</span>
      <div {...announcer.getLiveRegionProps()} />
    </div>
  );
}

const finger = (pointerId: number, clientX: number, clientY: number) => ({
  pointerId,
  pointerType: 'touch',
  isPrimary: pointerId === 1,
  button: 0,
  clientX,
  clientY,
});

const nextFrame = () =>
  act(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));

function setup(props: EditorProps = {}) {
  const onUpdates = vi.fn<(updates: GroupUpdate[]) => void>();
  const onTransaction = vi.fn<(transaction: GroupTransaction) => void>();
  const all = { onUpdates, onTransaction, ...props };
  const view = render(<Editor {...all} />);
  const grip = screen.getByTestId('grip-a');
  return {
    onUpdates,
    onTransaction,
    grip,
    update: (next: EditorProps) => view.rerender(<Editor {...all} {...next} />),
    phases: () => onTransaction.mock.calls.map(([{ kind, phase }]) => `${kind} ${phase}`),
  };
}

async function spreadFrom(target: Element, distance = 100) {
  fireEvent.pointerDown(target, finger(1, 100, 150));
  fireEvent.pointerDown(target, finger(2, 200, 150));
  fireEvent.pointerMove(target, finger(1, 150 - distance, 150));
  fireEvent.pointerMove(target, finger(2, 150 + distance, 150));
  await nextFrame();
}

const expectClose = (actual: Frame | null | undefined, expected: Frame) => {
  for (const name of ['x', 'y', 'width', 'height', 'rotation'] as const)
    expect(actual?.[name]).toBeCloseTo(expected[name], 6);
};

beforeEach(() => {
  rendered.length = 0;
  HTMLElement.prototype.setPointerCapture = vi.fn();
  HTMLElement.prototype.releasePointerCapture = vi.fn();
});

describe('usePinch with the options of a group', () => {
  it('scales every member and reports group transactions', async () => {
    const { grip, onTransaction, phases } = setup();
    await spreadFrom(grip);
    expect(latest().isPinching).toBe(true);
    const doubled = {
      x: 150 - (150 - pairBounds.x) * 2,
      y: 150 - (150 - pairBounds.y) * 2,
      width: pairBounds.width * 2,
      height: pairBounds.height * 2,
      rotation: 0,
    };
    expectClose(latest().group.frame, doubled);
    expectClose(latest().items[0]?.frame, { x: 50, y: 50, width: 80, height: 80, rotation: 0 });
    expectClose(latest().items[1]?.frame, { x: 170, y: 170, width: 80, height: 80, rotation: 20 });
    expect(latest().items[2]).toBe(initial[2]);
    fireEvent.pointerUp(grip, finger(2, 250, 150));
    expect(phases().slice(-3)).toEqual(['pinch start', 'pinch update', 'pinch end']);
    const end = onTransaction.mock.lastCall?.[0];
    expect(end?.members.map(({ id }) => id)).toEqual(['a', 'b']);
    expect(end?.members.map(member => member.initial)).toEqual(framesOf(initial.slice(0, 2)));
    expect(end?.members.map(member => member.frame)).toEqual(framesOf(latest().items.slice(0, 2)));
    expect(latest().isPinching).toBe(false);
  });

  it('follows the fingers with a rotated outline and keeps it after the pinch', async () => {
    const { grip } = setup();
    fireEvent.pointerDown(grip, finger(1, 100, 150));
    fireEvent.pointerDown(grip, finger(2, 200, 150));
    fireEvent.pointerMove(grip, finger(1, 150, 100));
    fireEvent.pointerMove(grip, finger(2, 150, 200));
    await nextFrame();
    expect(latest().group.frame?.rotation).toBeCloseTo(90, 6);
    fireEvent.pointerMove(grip, finger(1, 150 - 50 * Math.SQRT1_2, 150 - 50 * Math.SQRT1_2));
    fireEvent.pointerMove(grip, finger(2, 150 + 50 * Math.SQRT1_2, 150 + 50 * Math.SQRT1_2));
    await nextFrame();
    expect(latest().group.frame?.rotation).toBeCloseTo(45, 6);
    const live = latest().group.frame as Frame;
    fireEvent.pointerUp(grip, finger(1, 150 - 50 * Math.SQRT1_2, 150 - 50 * Math.SQRT1_2));
    expectClose(latest().group.frame, live);
    expectClose(live, { ...pairBounds, rotation: 45, x: live.x, y: live.y });
  });

  it('applies the constraints of the group', async () => {
    const { grip } = setup({ constraints: { maxWidth: 150 } });
    await spreadFrom(grip);
    expect(latest().group.frame?.width).toBeCloseTo(150, 6);
  });

  it('is disabled without items or with a disabled group', () => {
    const { update } = setup({ initialSelected: [] });
    expect(latest().group.getPinchOptions()).toMatchObject({
      disabled: true,
      frame: { width: 0, height: 0 },
    });
    act(() => latest().setSelected(['a']));
    expect(latest().group.getPinchOptions()).toMatchObject({
      disabled: false,
      frame: initial[0]?.frame,
    });
    update({ disabled: true });
    expect(latest().group.getPinchOptions().disabled).toBe(true);
  });

  it('keeps the result identity with inline constraints', () => {
    const { update } = setup({ constraints: { maxWidth: 500 } });
    const before = latest().group;
    update({ constraints: { maxWidth: 500 } });
    expect(latest().group).toBe(before);
    update({ constraints: { maxWidth: 400 } });
    expect(latest().group.getPinchOptions().constraints).toEqual({ maxWidth: 400 });
  });
});

describe('usePinch taking over a group drag', () => {
  async function dragThenPinch() {
    const harness = setup();
    const { grip } = harness;
    fireEvent.pointerDown(grip, finger(1, 100, 150));
    for (const x of [113.7, 121.3, 130]) {
      fireEvent.pointerMove(grip, finger(1, x, 150));
      await nextFrame();
    }
    expect(latest().group.frame?.x).toBeCloseTo(pairBounds.x + 30, 6);
    harness.onUpdates.mockClear();
    rendered.length = 0;
    fireEvent.pointerDown(grip, finger(2, 230, 150));
    return harness;
  }

  it('continues from the dragged members without a visible jump', async () => {
    const { onTransaction, onUpdates, phases } = await dragThenPinch();
    expect(phases().slice(-2)).toEqual(['move cancel', 'pinch start']);
    expect(rendered.map(({ items }) => Math.round(items[0]?.frame.x ?? 0))).not.toContain(100);
    expect(rendered.map(({ group }) => Math.round(group.frame?.x ?? 0))).not.toContain(
      Math.round(pairBounds.x)
    );
    expect(onUpdates.mock.calls.map(([[first]]) => first?.frame.x)).toEqual([100, 130]);
    const started = onTransaction.mock.lastCall?.[0];
    expect(started?.initial).toEqual(pairBounds);
    expect(started?.members.map(member => member.initial)).toEqual(framesOf(initial.slice(0, 2)));
    expect(started?.members[0]?.frame.x).toBeCloseTo(130, 6);
  });

  it('keeps computing from the members of before the drag', async () => {
    const { grip, onTransaction } = await dragThenPinch();
    fireEvent.pointerMove(grip, finger(1, 80, 150));
    fireEvent.pointerMove(grip, finger(2, 280, 150));
    await nextFrame();
    expectClose(latest().items[0]?.frame, { x: 80, y: 50, width: 80, height: 80, rotation: 0 });
    fireEvent.pointerUp(grip, finger(1, 80, 150));
    const end = onTransaction.mock.lastCall?.[0];
    expect(end?.members.map(member => member.initial)).toEqual(framesOf(initial.slice(0, 2)));
    expectClose(end?.initial, pairBounds);
  });

  it.each<[string, (grip: Element) => void]>([
    ['Escape', () => fireEvent.keyDown(window, { key: 'Escape' })],
    ['pointercancel', grip => fireEvent.pointerCancel(grip, finger(1, 130, 150))],
  ])('restores the members of before the drag exactly on %s', async (_, cancel) => {
    const { grip, phases } = await dragThenPinch();
    fireEvent.pointerMove(grip, finger(2, 283.3, 171.7));
    await nextFrame();
    cancel(grip);
    expect(framesOf(latest().items)).toEqual(framesOf(initial));
    expect(latest().group.frame).toEqual(pairBounds);
    expect(phases().at(-1)).toBe('pinch cancel');
  });

  it('starts clean when the drag had not moved', async () => {
    const { grip, onUpdates, onTransaction } = setup();
    fireEvent.pointerDown(grip, finger(1, 100, 150));
    fireEvent.pointerDown(grip, finger(2, 200, 150));
    expect(onUpdates).not.toHaveBeenCalled();
    fireEvent.pointerUp(grip, finger(2, 200, 150));
    expect(onUpdates).not.toHaveBeenCalled();
    expect(onTransaction).not.toHaveBeenCalled();
  });

  it('does not reuse the members of an older canceled drag', async () => {
    const { grip } = setup();
    fireEvent.pointerDown(grip, finger(1, 100, 150));
    fireEvent.pointerMove(grip, finger(1, 130, 150));
    await nextFrame();
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.pointerUp(grip, finger(1, 130, 150));
    act(() => latest().setSelected(['a', 'c']));
    await spreadFrom(grip);
    expect(latest().items[1]).toEqual(initial[1]);
    expectClose(latest().items[2]?.frame, { x: 650, y: 650, width: 80, height: 80, rotation: 0 });
  });

  it('takes over the drag of a single item handled by another controller', async () => {
    const onTransaction = vi.fn<(transaction: GroupTransaction) => void>();
    const frames: Frame[] = [initial[0]?.frame as Frame];
    const current = () => frames.at(-1) as Frame;
    function Single() {
      const [frame, setFrame] = useState(initial[0]?.frame as Frame);
      frames.push(frame);
      const item = useFrame({ frame, onChange: setFrame });
      const group = useGroup({
        items: [{ id: 'a', frame }],
        getFrame: member => member.frame,
        onChange: ([update]) => update && setFrame(update.frame),
        onTransaction,
      });
      const controller: PinchController[] = [group, item];
      const pinch = usePinch({ ...group.getPinchOptions(), controller });
      return (
        <div {...pinch.getPinchProps()}>
          <i data-testid="single" {...item.getDragProps()} />
        </div>
      );
    }
    render(<Single />);
    const target = screen.getByTestId('single');
    fireEvent.pointerDown(target, finger(1, 100, 150));
    fireEvent.pointerMove(target, finger(1, 130, 150));
    await nextFrame();
    fireEvent.pointerDown(target, finger(2, 230, 150));
    expect(current().x).toBeCloseTo(130, 6);
    expectClose(onTransaction.mock.lastCall?.[0].members[0]?.initial, initial[0]?.frame as Frame);
    fireEvent.pointerMove(target, finger(1, 80, 150));
    fireEvent.pointerMove(target, finger(2, 280, 150));
    await nextFrame();
    expectClose(current(), { x: 80, y: 50, width: 80, height: 80, rotation: 0 });
    fireEvent.keyDown(window, { key: 'Escape' });
    expectClose(current(), initial[0]?.frame as Frame);
  });
});

describe('usePinch while the group changes', () => {
  it('cancels when the members change', async () => {
    const { grip, phases } = setup();
    await spreadFrom(grip);
    act(() => latest().setSelected(['a']));
    expect(phases().at(-1)).toBe('pinch cancel');
    expect(framesOf(latest().items)).toEqual(framesOf(initial));
    expect(latest().isPinching).toBe(false);
    expect(latest().group.getPinchOptions().disabled).toBe(false);
  });

  it('survives a keyboard nudge of the same group', async () => {
    const { grip, phases } = setup();
    const { getKeyboardProps } = latest().group;
    render(<div data-testid="keys" {...getKeyboardProps()} />);
    await spreadFrom(grip);
    fireEvent.keyDown(screen.getByTestId('keys'), { key: 'ArrowRight' });
    fireEvent.pointerMove(grip, finger(2, 300, 150));
    await nextFrame();
    fireEvent.pointerUp(grip, finger(2, 300, 150));
    expect(phases().at(-1)).toBe('pinch end');
    expect(latest().items[0]?.frame.width).toBeCloseTo(100, 6);
  });

  it('works in the coordinates of a surface above', async () => {
    render(
      <Surface viewport={{ zoom: 2 }}>
        <Editor />
      </Surface>
    );
    const grip = screen.getByTestId('grip-a');
    fireEvent.pointerDown(grip, finger(1, 200, 300));
    fireEvent.pointerDown(grip, finger(2, 400, 300));
    fireEvent.pointerMove(grip, finger(1, 100, 300));
    fireEvent.pointerMove(grip, finger(2, 500, 300));
    await nextFrame();
    expectClose(latest().items[0]?.frame, { x: 50, y: 50, width: 80, height: 80, rotation: 0 });
  });
});

describe('usePinch contacts while it cannot start', () => {
  it('pinches with a first finger that selected the item it landed on', async () => {
    const { phases } = setup({ initialSelected: [] });
    const grip = screen.getByTestId('grip-c');
    fireEvent.pointerDown(grip, finger(1, 410, 420));
    expect(screen.getByTestId('ids').textContent).toBe('c');
    fireEvent.pointerDown(grip, finger(2, 430, 420));
    fireEvent.pointerMove(grip, finger(2, 450, 420));
    await nextFrame();
    expect(phases()).toContain('pinch start');
    expectClose(latest().items[2]?.frame, { x: 390, y: 380, width: 80, height: 80, rotation: 0 });
  });

  it.each<[string, EditorProps]>([
    ['disabled', { disabled: true }],
    ['without operations', { constraints: { operations: [] } }],
  ])('remembers a moved finger from while it was %s', async (_, props) => {
    const { grip, phases, update } = setup(props);
    fireEvent.pointerDown(grip, finger(1, 0, 0));
    fireEvent.pointerMove(grip, finger(1, 100, 150));
    update({ disabled: false, constraints: {} });
    fireEvent.pointerDown(grip, finger(2, 200, 150));
    fireEvent.pointerMove(grip, finger(1, 50, 150));
    fireEvent.pointerMove(grip, finger(2, 250, 150));
    await nextFrame();
    expect(phases()).toEqual(['pinch start', 'pinch update']);
    expectClose(latest().items[0]?.frame, { x: 50, y: 50, width: 80, height: 80, rotation: 0 });
  });

  it.each<[string, (grip: Element) => void]>([
    ['lifted', grip => fireEvent.pointerUp(grip, finger(1, 100, 150))],
    ['canceled', grip => fireEvent.pointerCancel(grip, finger(1, 100, 150))],
  ])('forgets a finger that was %s while disabled', (_, leave) => {
    const { grip, phases, update } = setup({ disabled: true });
    fireEvent.pointerDown(grip, finger(1, 100, 150));
    leave(grip);
    update({ disabled: false });
    fireEvent.pointerDown(grip, finger(2, 200, 150));
    expect(phases()).not.toContain('pinch start');
  });

  it('pairs only two of the fingers that landed while disabled', async () => {
    const { grip, phases, update } = setup({ disabled: true });
    fireEvent.pointerDown(grip, finger(1, 100, 150));
    fireEvent.pointerDown(grip, finger(2, 700, 700));
    update({ disabled: false });
    fireEvent.pointerDown(grip, finger(3, 200, 150));
    expect(phases()).toEqual([]);
    fireEvent.pointerMove(grip, finger(2, 900, 900));
    fireEvent.pointerUp(grip, finger(2, 900, 900));
    await nextFrame();
    expect(phases()).toEqual([]);
    fireEvent.pointerMove(grip, finger(3, 220, 150));
    await nextFrame();
    expect(phases()).toEqual(['pinch start', 'pinch update']);
    expect(latest().isPinching).toBe(true);
  });
});

describe('announcing a pinch that takes over a drag', () => {
  const spoken = () => screen.getByRole('status').textContent;

  async function handOver() {
    const harness = setup();
    fireEvent.pointerDown(harness.grip, finger(1, 100, 150));
    fireEvent.pointerMove(harness.grip, finger(1, 130, 150));
    await nextFrame();
    fireEvent.pointerDown(harness.grip, finger(2, 230, 150));
    return harness;
  }

  it('says nothing at the handoff and describes the end', async () => {
    const { grip } = await handOver();
    expect(spoken()).toBe('');
    fireEvent.pointerUp(grip, finger(2, 330, 150));
    expect(spoken()).toMatch(/Resized to /);
  });

  it('still says that the pinch was canceled', async () => {
    const { grip } = await handOver();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(spoken()).toBe('Canceled');
    fireEvent.pointerUp(grip, finger(1, 130, 150));
    fireEvent.pointerUp(grip, finger(2, 230, 150));
    fireEvent.pointerDown(grip, finger(1, 100, 150));
    fireEvent.pointerCancel(grip, finger(1, 100, 150));
    expect(spoken()).toMatch(/^Canceled/);
  });

  it('clears the region with an empty message, even twice', () => {
    function Region() {
      const announcer = useAnnouncer();
      return (
        <>
          <button onClick={() => announcer.announce('Saved')}>save</button>
          <button onClick={() => announcer.announce('')}>clear</button>
          <div {...announcer.getLiveRegionProps()} />
        </>
      );
    }
    render(<Region />);
    for (const [button, text] of [
      ['save', 'Saved'],
      ['clear', ''],
      ['clear', ''],
    ] as const) {
      fireEvent.click(screen.getByText(button));
      expect(spoken()).toBe(text);
    }
  });
});
