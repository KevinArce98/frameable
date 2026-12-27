import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import type { HTMLAttributes } from 'react';
import { expect, it, vi } from 'vitest';
import {
  useAnnouncer,
  useDraw,
  useFrame,
  useGroup,
  usePinch,
  useSelection,
  useSortable,
  useWarp,
} from '../src';
import type { Frame } from '../src';

const frame: Frame = { x: 0, y: 0, width: 100, height: 100, rotation: 0 };
const items = [{ id: 'a b', frame }];
const lists = [
  { id: 'todo', label: 'To do', items },
  { id: 'done', items: [] },
];

function Getters({
  user,
  onChange,
}: {
  user: HTMLAttributes<Element>;
  onChange: (next: Frame) => void;
}) {
  const [current, setCurrent] = useState(frame);
  const change = (next: Frame) => {
    setCurrent(next);
    onChange(next);
  };
  const box = useFrame({ frame: current, onChange: change });
  const pinch = usePinch({ frame, onChange });
  const warp = useWarp({ frame, onChange: () => undefined });
  const draw = useDraw({ onDraw: onChange, disabled: true });
  const announcer = useAnnouncer();
  const sel = useSelection({
    items,
    selected: ['a b'],
    onChange: () => undefined,
    getFrame: item => item.frame,
  });
  const sort = useSortable({
    lists,
    getFrame: item => item.frame,
    onChange: () => undefined,
  });
  return (
    <>
      <div data-testid="drag" {...box.getDragProps(user)} />
      <div data-testid="handle" {...box.getHandleProps('e', user)} />
      <div data-testid="rotate" {...box.getRotateProps(user)} />
      <div data-testid="skew" {...box.getSkewProps('n', user)} />
      <div data-testid="corner" {...warp.getCornerProps('nw', user)} />
      <div data-testid="pinch" {...pinch.getPinchProps(user)} />
      <div data-testid="draw" {...draw.getDrawProps(user)} />
      <div data-testid="surface" {...sel.getSurfaceProps(user)} />
      <div data-testid="card" {...sort.getItemProps(items[0]!, user)} />
      <div data-testid="live" {...announcer.getLiveRegionProps(user)} />
      <div data-testid="todo" {...sort.getListProps('todo', user)} />
      <div data-testid="done" {...sort.getListProps('done')} />
      <div
        data-testid="all"
        {...box.getDragProps(box.getKeyboardProps(sel.getItemProps(items[0]!, user)))}
      />
    </>
  );
}

function setup() {
  const onPointerDown = vi.fn<() => void>();
  const onChange = vi.fn<(next: Frame) => void>();
  const user = { className: 'mine', style: { color: 'red', touchAction: 'pan-y' }, onPointerDown };
  render(<Getters user={user} onChange={onChange} />);
  return { onPointerDown, onChange };
}

const touching = [
  'drag',
  'handle',
  'rotate',
  'skew',
  'corner',
  'pinch',
  'draw',
  'surface',
  'card',
  'all',
];

it.each(touching)('%s keeps the props of the user and its own touch-action', id => {
  const { onPointerDown } = setup();
  const element = screen.getByTestId(id);
  expect(element.className).toBe('mine');
  expect(element.style.color).toBe('red');
  expect(element.style.touchAction).toBe('none');
  fireEvent.pointerDown(element, { pointerId: 1, button: 0 });
  expect(onPointerDown).toHaveBeenCalledOnce();
});

it('merges several getters into one element', () => {
  const { onChange } = setup();
  const element = screen.getByTestId('all');
  expect(element.getAttribute('data-frameable')).toBe('move');
  expect(element.getAttribute('data-frameable-item')).toBe('a b');
  expect(element.getAttribute('aria-roledescription')).toBe('movable frame');
  fireEvent.keyDown(element, { key: 'ArrowRight' });
  expect(onChange).toHaveBeenLastCalledWith({ ...frame, x: 1 });
  fireEvent.keyUp(element, { key: 'ArrowRight' });
  fireEvent.pointerDown(element, { pointerId: 1, button: 0, clientX: 0, clientY: 0 });
  fireEvent.pointerUp(element, { pointerId: 1, button: 0, clientX: 20, clientY: 0 });
  expect(onChange).toHaveBeenLastCalledWith({ ...frame, x: 21 });
});

it('lets the user replace the role and the labels', () => {
  function Box() {
    const box = useFrame({ frame, onChange: () => undefined });
    return (
      <div {...box.getKeyboardProps({ role: 'option', 'aria-label': 'Foto', tabIndex: -1 })} />
    );
  }
  render(<Box />);
  expect(screen.getByRole('option', { name: 'Foto' }).tabIndex).toBe(-1);
});

it('links every list with its items', () => {
  setup();
  const todo = screen.getByRole('list', { name: 'To do' });
  const card = screen.getByTestId('card');
  expect(card.getAttribute('role')).toBe('listitem');
  expect(card.id).not.toContain(' ');
  expect(todo.getAttribute('aria-owns')).toBe(card.id);
  expect(screen.getByTestId('done').hasAttribute('aria-owns')).toBe(false);
});

it('explains a missing id', () => {
  function Wrong() {
    const sel = useSelection({
      items,
      selected: [],
      onChange: () => undefined,
      getFrame: item => item.frame,
    });
    return <div {...sel.getItemProps('a' as never)} />;
  }
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  expect(() => render(<Wrong />)).toThrow('Pass the item itself');
  vi.restoreAllMocks();
});

it('gives an item the same props again, so that a memoized one does not render', () => {
  const seen: { selection: object; sort: object }[] = [];
  const pair = [{ id: 'a' }, { id: 'b' }];
  const pairLists = [{ id: 'list', items: pair }];
  const getFrame = () => ({ x: 0, y: 0, width: 10, height: 10, rotation: 0 });
  function Items({ selected }: { selected: string[] }) {
    const selection = useSelection({ items: pair, selected, getFrame, onChange: () => undefined });
    const sort = useSortable({ lists: pairLists, getFrame, onChange: () => undefined });
    const [first] = pair;
    if (first)
      seen.push({ selection: selection.getItemProps(first), sort: sort.getItemProps(first) });
    return null;
  }
  const { rerender } = render(<Items selected={[]} />);
  const before = seen.at(-1);
  rerender(<Items selected={['b']} />);
  const after = seen.at(-1);
  expect(after).not.toBe(before);
  for (const kind of ['selection', 'sort'] as const) {
    const names = Object.keys(before?.[kind] ?? {}) as never[];
    expect(names.length).toBeGreaterThan(1);
    for (const name of names) expect(after?.[kind][name]).toBe(before?.[kind][name]);
  }
});

it('takes items of any type with an id, and marks a disabled group', () => {
  function Wrapped<T extends { id: string }>({ members }: { members: T[] }) {
    const group = useGroup({
      items: members,
      getFrame: () => ({ x: 0, y: 0, width: 10, height: 10, rotation: 0 }),
      onChange: () => undefined,
      disabled: true,
    });
    const { style, ...props } = group.getDragProps();
    return (
      <div data-testid="off" data-operations={group.operations.length} style={style} {...props} />
    );
  }
  render(<Wrapped members={[{ id: 'a' }]} />);
  const off = screen.getByTestId('off');
  expect(off.dataset).toMatchObject({ operations: '4', frameableDisabled: '' });
});
