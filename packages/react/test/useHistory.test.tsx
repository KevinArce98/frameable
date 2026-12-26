import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode, useState } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { snapToFrames, useFrame, useGroup, useHistory, usePinch } from '../src';
import type { Frame, UseGroupResult, UseHistoryResult } from '../src';

type Item = { id: string; frame: Frame };

const at = (x: number): Frame => ({ x, y: 0, width: 100, height: 100, rotation: 0 });
const initial: Item[] = [
  { id: 'a', frame: at(0) },
  { id: 'b', frame: at(300) },
];

type Rendered = { items: Item[]; history: UseHistoryResult; group: UseGroupResult };

let rendered: Rendered;

function Editor({ onRender }: { onRender: (result: Rendered) => void }) {
  const [value, setItems] = useState(initial);
  const [first] = value as [Item];
  const update = (updates: Item[]) =>
    setItems(current =>
      current.map(item => ({ ...item, ...updates.find(({ id }) => id === item.id) }))
    );
  const history = useHistory({ value, onChange: setItems });
  const { onTransaction } = history;
  const onChange = (frame: Frame) => update([{ id: 'a', frame }]);
  const box = useFrame({ frame: first.frame, onChange, onTransaction });
  const pinch = usePinch({
    frame: first.frame,
    onChange,
    onTransaction,
    snap: snapToFrames([at(300)]),
  });
  const group = useGroup({
    items: value,
    getFrame: item => item.frame,
    onChange: update,
    onTransaction,
  });
  onRender({ items: value, history, group });
  return (
    <div data-testid="surface" {...pinch.getPinchProps()}>
      <div data-testid="box" {...box.getDragProps()} {...box.getKeyboardProps()} />
      <output data-testid="guides">{pinch.guides.length}</output>
    </div>
  );
}

const frames = () => rendered.items.map(({ frame }) => frame.x);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
  Object.assign(HTMLElement.prototype, {
    setPointerCapture: vi.fn(),
    releasePointerCapture: vi.fn(),
  });
  render(
    <StrictMode>
      <Editor
        onRender={result => {
          rendered = result;
        }}
      />
    </StrictMode>
  );
  return () => vi.useRealTimers();
});

const touch = (type: 'Down' | 'Move' | 'Up', pointerId: number, clientX: number) => {
  fireEvent[`pointer${type}`](screen.getByTestId('box'), {
    pointerId,
    clientX,
    clientY: 50,
    button: 0,
    pointerType: 'touch',
    isPrimary: pointerId === 1,
  });
  act(() => void vi.advanceTimersToNextFrame());
};

const nextTask = () => act(() => new Promise<void>(resolve => setTimeout(resolve)));

it('undoes a drag, a held key and an arrangement', async () => {
  touch('Down', 1, 0);
  touch('Move', 1, 40);
  touch('Up', 1, 40);
  await nextTask();
  const box = screen.getByTestId('box');
  fireEvent.keyDown(box, { key: 'ArrowRight' });
  fireEvent.keyDown(box, { key: 'ArrowRight', repeat: true });
  fireEvent.keyUp(box, { key: 'ArrowRight' });
  await nextTask();
  act(() => rendered.group.arrange(all => all.map(frame => ({ ...frame, x: 7 }))));
  expect(frames()).toEqual([7, 7]);
  act(() => rendered.history.undo());
  expect(frames()).toEqual([42, 300]);
  act(() => rendered.history.undo());
  expect(frames()).toEqual([40, 300]);
  act(() => rendered.history.undo());
  expect(rendered.items).toBe(initial);
  expect(rendered.history).toMatchObject({ canUndo: false, canRedo: true });
  act(() => {
    rendered.history.redo();
    rendered.history.redo();
    rendered.history.redo();
  });
  expect(frames()).toEqual([7, 7]);
});

it('undoes a drag that became a pinch in one step', () => {
  touch('Down', 1, 0);
  touch('Move', 1, 30);
  touch('Down', 2, 130);
  touch('Move', 2, 200);
  touch('Up', 2, 200);
  expect(rendered.items[0]?.frame.width).toBeGreaterThan(100);
  expect(rendered.history.canUndo).toBe(true);
  act(() => rendered.history.undo());
  expect(rendered.items).toBe(initial);
  expect(rendered.history.canUndo).toBe(false);
});

it('shows the guides of a pinch while it lasts', () => {
  touch('Down', 1, 0);
  touch('Down', 2, 100);
  touch('Move', 2, 298);
  expect(rendered.items[0]?.frame.x).toBeCloseTo(2);
  expect(rendered.items[0]?.frame.width).toBeCloseTo(298);
  expect(screen.getByTestId('guides').textContent).toBe('2');
  touch('Up', 2, 298);
  expect(screen.getByTestId('guides').textContent).toBe('0');
});

it('keeps its functions between renders', () => {
  const { undo, onTransaction } = rendered.history;
  act(() => rendered.history.record());
  expect(rendered.history.canUndo).toBe(true);
  expect(rendered.history).toMatchObject({ undo, onTransaction });
});
