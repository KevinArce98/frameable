import { act, fireEvent, render, screen } from '@testing-library/react';
import { createRef, useImperativeHandle, useState } from 'react';
import type { RefObject } from 'react';
import { beforeAll, expect, it, vi } from 'vitest';
import { Transformer, useFrame, useGroup, useHistory, usePinch } from '../src';
import type { Frame, GroupTransaction, UseGroupResult, UseHistoryResult } from '../src';

beforeAll(() => {
  HTMLElement.prototype.setPointerCapture = () => undefined;
  HTMLElement.prototype.releasePointerCapture = () => undefined;
});

const frameAt = (x: number): Frame => ({ x, y: 0, width: 100, height: 100, rotation: 0 });
const pointer = (clientX: number, buttons = 1) => ({
  pointerId: 1,
  isPrimary: true,
  buttons,
  clientX,
  clientY: 50,
});
const nextFrame = () =>
  act(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));

it('undoes to the value before a drag that rounds itself when it ends', async () => {
  function Box() {
    const [frame, setFrame] = useState(frameAt(0));
    const history = useHistory({ value: frame, onChange: setFrame });
    const box = useFrame({
      frame,
      onChange: setFrame,
      onTransaction: transaction => {
        history.onTransaction(transaction);
        const { phase, source } = transaction;
        if (phase === 'end' && source === 'pointer')
          box.transform({ x: Math.round(transaction.frame.x / 10) * 10 });
      },
    });
    return (
      <>
        <div data-testid="box" {...box.getDragProps()}>
          {frame.x}
        </div>
        <button onClick={history.undo} disabled={!history.canUndo}>
          Undo
        </button>
      </>
    );
  }
  render(<Box />);
  const box = screen.getByTestId('box');
  fireEvent.pointerDown(box, pointer(0));
  fireEvent.pointerMove(box, pointer(17));
  await nextFrame();
  fireEvent.pointerUp(box, pointer(43, 0));
  await nextFrame();
  expect(box.textContent).toBe('40');
  fireEvent.click(screen.getByRole('button'));
  expect(box.textContent).toBe('0');
  expect(screen.getByRole('button').hasAttribute('disabled')).toBe(true);
});

type Item = { id: string; frame: Frame };
type Handles = { group: UseGroupResult; history: UseHistoryResult; items: Item[] };

function Board({
  handles,
  limit = Infinity,
  onTransaction,
  onWrite,
}: {
  handles: RefObject<Handles | null>;
  limit?: number;
  onTransaction?: (transaction: GroupTransaction) => void;
  onWrite?: (cancel: () => void) => void;
}) {
  const [items, setItems] = useState<Item[]>([
    { id: 'a', frame: frameAt(0) },
    { id: 'b', frame: frameAt(200) },
  ]);
  const history = useHistory({ value: items, onChange: setItems });
  const group = useGroup({
    items,
    getFrame: item => item.frame,
    onChange: updates => {
      setItems(all => all.map((item, index) => ({ ...item, ...updates[index] })));
      if ((updates[0]?.frame.x ?? 0) > limit) group.transform({ x: limit });
      onWrite?.(() => pinch.cancel());
    },
    onTransaction: transaction => {
      history.onTransaction(transaction);
      onTransaction?.(transaction);
    },
  });
  const pinch = usePinch(group.getPinchOptions());
  useImperativeHandle(handles, () => ({ group, history, items }));
  return (
    <div {...pinch.getPinchProps()}>
      <Transformer data-testid="group" {...group.getTransformerProps()} />
    </div>
  );
}

it('ends the drag of a group that is changed from its own onChange', async () => {
  const handles = createRef<Handles>();
  const log: string[] = [];
  render(
    <Board
      handles={handles}
      limit={50}
      onTransaction={({ phase, source }) => log.push(`${phase} ${source}`)}
    />
  );
  const box = screen.getByTestId('group');
  fireEvent.pointerDown(box, pointer(0));
  fireEvent.pointerUp(box, pointer(80, 0));
  await nextFrame();
  expect(log).toEqual(['start pointer', 'end pointer']);
  expect(handles.current?.history.canUndo).toBe(true);
  act(() => handles.current?.history.undo());
  expect(handles.current?.items.map(({ frame }) => frame.x)).toEqual([0, 200]);
});

it('sends a start before the cancel of a pinch that is refused while it takes over', async () => {
  const handles = createRef<Handles>();
  const log: string[] = [];
  let isTakingOver = false;
  const onWrite = vi.fn((cancel: () => void) => {
    if (isTakingOver) cancel();
  });
  render(
    <Board
      handles={handles}
      onWrite={onWrite}
      onTransaction={({ kind, phase }) => log.push(`${kind} ${phase}`)}
    />
  );
  const finger = (pointerId: number, clientX: number) => ({
    ...pointer(clientX),
    pointerId,
    pointerType: 'touch',
    isPrimary: pointerId === 1,
  });
  const box = screen.getByTestId('group');
  fireEvent.pointerDown(box, finger(1, 20));
  fireEvent.pointerMove(box, finger(1, 60));
  await nextFrame();
  isTakingOver = true;
  fireEvent.pointerDown(box, finger(2, 160));
  fireEvent.pointerMove(box, finger(2, 200));
  await nextFrame();
  const pinches = log.filter(entry => entry.startsWith('pinch'));
  expect(pinches[0]).toBe('pinch start');
  expect(pinches.filter(entry => entry === 'pinch start')).toHaveLength(
    pinches.filter(entry => entry === 'pinch cancel').length
  );
});

it('adds up an arrangement and a transform made in one handler', () => {
  const handles = createRef<Handles>();
  render(<Board handles={handles} />);
  act(() => {
    handles.current?.group.arrange(frames => frames.map(frame => ({ ...frame, y: 30 })));
    handles.current?.group.transform({ x: 100 });
  });
  expect(handles.current?.items.map(({ frame }) => [frame.x, frame.y])).toEqual([
    [100, 30],
    [300, 30],
  ]);
});
