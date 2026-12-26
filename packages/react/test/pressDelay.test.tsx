import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode, useState } from 'react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { Transformer, arrangeFrames, useFrame, useGroup, useSortable } from '../src';
import type { Frame, Transaction } from '../src';

const start: Frame = { x: 10, y: 10, width: 100, height: 50, rotation: 0 };
const DELAY = 250;
const finger = { pointerId: 5, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1 };
const at = (clientX: number, clientY = 0) => ({ ...finger, clientX, clientY });

beforeAll(() => {
  Element.prototype.setPointerCapture = vi.fn<(pointerId: number) => void>();
  Element.prototype.releasePointerCapture = vi.fn<(pointerId: number) => void>();
});

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const rest = (milliseconds = DELAY) => act(() => vi.advanceTimersByTime(milliseconds));

function drag(element: Element, waits: boolean) {
  fireEvent.pointerDown(element, at(0));
  if (waits) rest();
  fireEvent.pointerMove(element, at(30));
  fireEvent.pointerUp(element, at(30));
}

it('lets a swipe go by and moves the frame after a hold, in Strict Mode', () => {
  let frame = start;
  const phases: string[] = [];
  function Box() {
    const [value, setValue] = useState(start);
    const { isActive, getDragProps, getHandleProps } = useFrame({
      frame: value,
      onChange: setValue,
      onTransaction: ({ phase }: Transaction) => phases.push(phase),
      pressDelay: DELAY,
    });
    frame = value;
    return (
      <div data-testid="box" data-active={isActive} {...getDragProps()}>
        <span data-testid="handle" {...getHandleProps('e')} />
      </div>
    );
  }
  render(
    <StrictMode>
      <Box />
    </StrictMode>
  );
  const box = screen.getByTestId('box');
  expect(box.style.touchAction).toBe('');
  expect(box.style.userSelect).toBe('none');
  expect(screen.getByTestId('handle').style.touchAction).toBe('none');

  drag(box, false);
  rest();
  expect(phases).toEqual([]);

  fireEvent.pointerDown(box, at(0));
  rest();
  expect(box.dataset.active).toBe('true');
  fireEvent.pointerMove(box, at(30));
  fireEvent.pointerUp(box, at(30));
  expect(frame.x).toBe(start.x + 30);
  expect(box.dataset.active).toBe('false');
  expect(phases[0]).toBe('start');
  expect(phases.at(-1)).toBe('end');

  drag(screen.getByTestId('handle'), false);
  expect(frame.width).toBe(start.width + 30);
});

it('forgets a waiting finger when the frame is disabled or unmounts', () => {
  const onTransaction = vi.fn();
  function Box({ disabled }: { disabled: boolean }) {
    const options = { frame: start, onChange: vi.fn(), onTransaction, pressDelay: DELAY };
    const { getDragProps } = useFrame({ ...options, disabled });
    return <div data-testid="box" {...getDragProps()} />;
  }
  const { rerender, unmount } = render(<Box disabled={false} />);
  fireEvent.pointerDown(screen.getByTestId('box'), at(0));
  rerender(<Box disabled />);
  rerender(<Box disabled={false} />);
  rest();
  fireEvent.pointerDown(screen.getByTestId('box'), at(0));
  unmount();
  rest();
  expect(onTransaction).not.toHaveBeenCalled();
});

it('works in groups, transformers and sortable lists', () => {
  const moved = { group: 0, transformer: 0 };
  const order = { ids: 'abc' };
  const frames = arrangeFrames([1, 2, 3].map(() => ({ width: 100, height: 20 })));

  function Everything() {
    const [ids, setIds] = useState(['a', 'b', 'c'].map(id => ({ id })));
    order.ids = ids.map(({ id }) => id).join('');
    const group = useGroup({
      items: [{ id: 'one', frame: start }],
      getFrame: item => item.frame,
      onChange: ([update]) => {
        moved.group = update?.frame.x ?? 0;
      },
      pressDelay: DELAY,
    });
    const list = useSortable({
      lists: [{ id: 'list', items: ids }],
      getFrame: item => frames[ids.findIndex(({ id }) => id === item.id)] ?? start,
      onChange: ([next]) => next && setIds([...next.items]),
      pressDelay: DELAY,
    });
    return (
      <>
        <div data-testid="group" {...group.getDragProps()} />
        <Transformer
          data-testid="transformer"
          frame={start}
          pressDelay={DELAY}
          onChange={({ x }) => {
            moved.transformer = x;
          }}
        />
        {ids.map(item => (
          <div key={item.id} data-testid={item.id} {...list.getItemProps(item)} />
        ))}
      </>
    );
  }
  render(<Everything />);
  for (const name of ['group', 'transformer'] as const) {
    const element = screen.getByTestId(name);
    expect(element.style.touchAction).toBe('');
    expect(element.getAttribute('pressdelay')).toBeNull();
    drag(element, false);
    expect(moved[name]).toBe(0);
    drag(element, true);
    expect(moved[name]).toBe(start.x + 30);
  }
  const card = screen.getByTestId('a');
  const swipe = (waits: boolean) => {
    fireEvent.pointerDown(card, at(50, 10));
    if (waits) rest();
    fireEvent.pointerMove(window, at(50, 60));
    fireEvent.pointerUp(window, at(50, 60));
  };
  swipe(false);
  expect(order.ids).toBe('abc');
  swipe(true);
  expect(order.ids).toBe('bca');
});
