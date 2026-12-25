import { act, fireEvent, render, screen } from '@testing-library/react';
import { createRef, useImperativeHandle, useState } from 'react';
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { describeTransaction, snapToGrid, useFrame, useSelection, useWarp } from '../src';
import type {
  AnyTransaction,
  Frame,
  SelectionTransaction,
  UseFrameOptions,
  UseSelectionResult,
} from '../src';

beforeAll(() => {
  HTMLElement.prototype.setPointerCapture = () => undefined;
  HTMLElement.prototype.releasePointerCapture = () => undefined;
});

const start: Frame = { x: 0, y: 0, width: 100, height: 100, rotation: 0 };
const at = (clientX: number, clientY = 0, extra: object = {}) => ({
  pointerId: 1,
  button: 0,
  clientX,
  clientY,
  ...extra,
});
const nextFrame = () =>
  act(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));

const log: string[] = [];
const ids = new Set<string>();
const onChange = vi.fn<(value: unknown) => void>();
const record = (transaction: AnyTransaction) => {
  log.push(`${transaction.kind} ${transaction.phase} ${transaction.source}`);
  ids.add(transaction.id);
};

beforeEach(() => {
  log.length = 0;
  ids.clear();
  onChange.mockClear();
});

function Box(options: Partial<UseFrameOptions>) {
  const [frame, setFrame] = useState(start);
  const box = useFrame({
    ...options,
    frame,
    onChange: next => {
      setFrame(next);
      onChange(next);
    },
    onTransaction: record,
  });
  return <div data-testid="box" {...box.getDragProps()} {...box.getKeyboardProps()} />;
}

it('sends nothing while the frame stays the same', async () => {
  render(<Box snap={snapToGrid(50)} />);
  const box = screen.getByTestId('box');
  fireEvent.pointerDown(box, at(0));
  for (const x of [5, 10, 15]) {
    fireEvent.pointerMove(box, at(x));
    await nextFrame();
  }
  expect(log).toEqual(['move start pointer']);
  for (const x of [30, 35, 40]) {
    fireEvent.pointerMove(box, at(x));
    await nextFrame();
  }
  fireEvent.pointerUp(box, at(41));
  expect(onChange).toHaveBeenCalledOnce();
  expect(log).toEqual(['move start pointer', 'move update pointer', 'move end pointer']);
});

it('makes one transaction of a held arrow', () => {
  render(<Box />);
  const box = screen.getByTestId('box');
  fireEvent.keyDown(box, { key: 'ArrowRight' });
  for (let press = 0; press < 5; press += 1)
    fireEvent.keyDown(box, { key: 'ArrowRight', repeat: true });
  fireEvent.keyUp(box, { key: 'ArrowRight' });
  expect(onChange).toHaveBeenLastCalledWith({ ...start, x: 6 });
  expect(log.filter(entry => entry !== 'move update keyboard')).toEqual([
    'move start keyboard',
    'move end keyboard',
  ]);
  expect(ids.size).toBe(1);
});

it('splits the transaction when the keys change, and ends it on blur', () => {
  render(<Box />);
  const box = screen.getByTestId('box');
  act(() => box.focus());
  fireEvent.keyDown(box, { key: 'ArrowRight' });
  fireEvent.keyDown(box, { key: 'ArrowRight', altKey: true, repeat: false });
  act(() => box.blur());
  expect(log.filter(entry => !entry.includes('update'))).toEqual([
    'move start keyboard',
    'move end keyboard',
    'resize start keyboard',
    'resize end keyboard',
  ]);
});

it('keeps a nudge when the frame unmounts while the key is held', () => {
  const { unmount } = render(<Box />);
  fireEvent.keyDown(screen.getByTestId('box'), { key: 'ArrowRight' });
  unmount();
  expect(log.at(-1)).toBe('move end keyboard');
  expect(onChange).toHaveBeenCalledOnce();
});

it('sends nothing for a key that cannot move the frame', () => {
  render(<Box constraints={{ bounds: start }} />);
  fireEvent.keyDown(screen.getByTestId('box'), { key: 'ArrowRight' });
  expect(log).toEqual([]);
  expect(onChange).not.toHaveBeenCalled();
});

it('sends nothing for a warp press', () => {
  function Corner() {
    const { getCornerProps } = useWarp({ frame: start, onChange, onTransaction: record });
    return <div data-testid="corner" {...getCornerProps('nw')} />;
  }
  render(<Corner />);
  fireEvent.pointerDown(screen.getByTestId('corner'), at(0));
  fireEvent.pointerUp(screen.getByTestId('corner'), at(1));
  expect(log).toEqual([]);
});

it('reports every way of changing a selection', () => {
  const items = ['a', 'b'].map((id, index) => ({ id, frame: { ...start, x: index * 200 } }));
  const last = vi.fn<(transaction: SelectionTransaction) => void>();
  const apiRef = createRef<UseSelectionResult<{ id: string; frame: Frame }>>();
  function Board() {
    const [selected, setSelected] = useState<string[]>([]);
    const sel = useSelection({
      items,
      selected,
      onChange: setSelected,
      getFrame: item => item.frame,
      onTransaction: transaction => {
        record(transaction);
        last(transaction);
      },
    });
    useImperativeHandle(apiRef, () => sel);
    return (
      <div data-testid="surface" {...sel.getSurfaceProps()}>
        <div data-testid="a" tabIndex={0} {...sel.getItemProps(items[0]!)} />
      </div>
    );
  }
  render(<Board />);
  const surface = screen.getByTestId('surface');
  const a = screen.getByTestId('a');
  const ends = () => log.filter(entry => entry.includes('end'));

  fireEvent.pointerDown(a, at(10, 10));
  fireEvent.pointerUp(a, at(10, 10));
  expect(log).toEqual(['select start pointer', 'select update pointer', 'select end pointer']);
  expect(last.mock.lastCall?.[0]).toMatchObject({ initial: [], selected: ['a'], marquee: null });
  expect(describeTransaction(last.mock.lastCall?.[0] as SelectionTransaction)).toBe('1 selected');

  fireEvent.pointerDown(a, at(10, 10));
  fireEvent.pointerUp(a, at(10, 10));
  expect(ends()).toHaveLength(1);

  fireEvent.keyDown(a, { key: 'a', ctrlKey: true });
  fireEvent.pointerDown(surface, at(500, 500));
  fireEvent.pointerUp(surface, at(500, 500));
  act(() => apiRef.current?.selectAll());
  act(() => apiRef.current?.clear());
  act(() => apiRef.current?.clear());
  expect(ends()).toEqual([
    'select end pointer',
    'select end keyboard',
    'select end pointer',
    'select end programmatic',
    'select end programmatic',
  ]);
  expect(describeTransaction(last.mock.lastCall?.[0] as SelectionTransaction)).toBe(
    'Nothing selected'
  );
});

it('narrows every transaction by its kind', () => {
  const nameOf = (transaction: AnyTransaction<{ id: string }>): string => {
    switch (transaction.kind) {
      case 'move':
      case 'rotate':
      case 'pinch':
        return String(transaction.frame.x);
      case 'resize':
        return transaction.handle ?? 'se';
      case 'skew': {
        const handle: 'n' | 'e' | 's' | 'w' | undefined = transaction.handle;
        return handle ?? 'n';
      }
      case 'select':
        return transaction.selected.join();
      case 'sort':
        return transaction.lists[0]?.items[0]?.id ?? '';
      case 'warp':
        return transaction.corner;
      default: {
        const unreachable: never = transaction;
        return unreachable;
      }
    }
  };
  expect(nameOf).toBeTypeOf('function');
});
