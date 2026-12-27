import { act, fireEvent, render, screen } from '@testing-library/react';
import { memo, useCallback, useState } from 'react';
import type { HTMLAttributes } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { useFrame, useSelection } from '../src';
import type { Frame } from '../src';
import { fakeFrames, passFrames, pointer } from './helpers';

type Item = { id: string; frame: Frame };

const COUNT = 200;
const renders = vi.fn<(id: string) => void>();
const renderedIds = () => [...new Set(renders.mock.calls.map(([id]) => id))];

const initialItems: Item[] = Array.from({ length: COUNT }, (_, index) => ({
  id: `item-${index}`,
  frame: { x: index * 20, y: 0, width: 10, height: 10, rotation: 0 },
}));

beforeEach(() => {
  fakeFrames();
  renders.mockClear();
});

it('renders only the box that is dragged, once per frame', () => {
  const Box = memo(function Box({
    item,
    onFrame,
  }: {
    item: Item;
    onFrame: (id: string, frame: Frame) => void;
  }) {
    renders(item.id);
    const { getDragProps } = useFrame({
      frame: item.frame,
      onChange: frame => onFrame(item.id, frame),
    });
    return <div data-testid={item.id} {...getDragProps()} />;
  });
  function Canvas() {
    const [items, setItems] = useState(initialItems);
    const onFrame = useCallback(
      (id: string, frame: Frame) =>
        setItems(list => list.map(item => (item.id === id ? { ...item, frame } : item))),
      []
    );
    return items.map(item => <Box key={item.id} item={item} onFrame={onFrame} />);
  }
  render(<Canvas />, { reactStrictMode: false });
  const box = screen.getByTestId('item-7');
  fireEvent.pointerDown(box, pointer(0, 0));
  fireEvent.pointerMove(box, pointer(10, 0));
  passFrames(1);
  renders.mockClear();
  for (let frame = 1; frame <= 5; frame += 1) {
    fireEvent.pointerMove(box, pointer(10 + frame, 0));
    fireEvent.pointerMove(box, pointer(20 + frame, 0));
    passFrames(1);
  }
  expect(renderedIds()).toEqual(['item-7']);
  expect(renders).toHaveBeenCalledTimes(5);
});

it('renders only the items whose selection changes', () => {
  const Row = memo(function Row({ id, ...props }: HTMLAttributes<HTMLElement> & { id: string }) {
    renders(id);
    return <div {...props} />;
  });
  const getFrame = (item: Item) => item.frame;
  function List() {
    const [selected, setSelected] = useState<string[]>([]);
    const { getSurfaceProps, getItemProps, selectAll } = useSelection({
      items: initialItems,
      selected,
      getFrame,
      onChange: setSelected,
    });
    return (
      <div data-testid="surface" {...getSurfaceProps()}>
        <button onClick={selectAll}>all</button>
        {initialItems.map(item => (
          <Row key={item.id} id={item.id} {...getItemProps(item)} />
        ))}
      </div>
    );
  }
  render(<List />, { reactStrictMode: false });
  renders.mockClear();
  const surface = screen.getByTestId('surface');
  fireEvent.pointerDown(surface, pointer(-5, -5));
  fireEvent.pointerMove(surface, pointer(35, 20));
  passFrames(1);
  expect(renderedIds()).toEqual(['item-0', 'item-1']);
  renders.mockClear();
  fireEvent.pointerMove(surface, pointer(55, 20));
  passFrames(1);
  expect(renderedIds()).toEqual(['item-2']);
  fireEvent.pointerUp(surface, pointer(55, 20));
  renders.mockClear();
  act(() => screen.getByText('all').click());
  expect(renderedIds()).toHaveLength(COUNT - 3);
});
