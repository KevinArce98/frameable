import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { beforeAll, expect, it, vi } from 'vitest';
import { useDraw, useSelection } from '../src';
import type { Frame, UseDrawOptions, UseDrawResult } from '../src';

const item: { id: string; frame: Frame } = {
  id: 'a',
  frame: { x: 0, y: 0, width: 50, height: 50, rotation: 0 },
};

beforeAll(() => {
  HTMLElement.prototype.setPointerCapture = vi.fn();
  HTMLElement.prototype.releasePointerCapture = vi.fn();
});

const pointer = (clientX: number, clientY: number) => ({
  pointerId: 1,
  button: 0,
  clientX,
  clientY,
});

const nextFrame = () =>
  act(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));

function setup(initial: Partial<UseDrawOptions> = {}) {
  const onDraw = vi.fn<(frame: Frame) => void>();
  const onUserDown = vi.fn();
  const state = {} as { draw: UseDrawResult; selected: string[] };

  function Canvas(options: Partial<UseDrawOptions>) {
    const [selected, setSelected] = useState<string[]>([]);
    const draw = useDraw({ onDraw, ...options });
    const sel = useSelection({
      items: [item],
      selected,
      onChange: setSelected,
      getFrame: ({ frame }) => frame,
    });
    Object.assign(state, { draw, selected });
    return (
      <div
        data-testid="surface"
        {...sel.getSurfaceProps(
          draw.getDrawProps({ onPointerDownCapture: onUserDown, style: { color: 'red' } })
        )}
      >
        <div data-testid="item" {...sel.getItemProps(item)} />
      </div>
    );
  }

  const { rerender } = render(<Canvas {...initial} />);
  return {
    state,
    onDraw,
    onUserDown,
    update: (options: Partial<UseDrawOptions>) => rerender(<Canvas {...options} />),
  };
}

it('draws over the items without selecting them', async () => {
  const { state, onDraw, onUserDown } = setup();
  const target = screen.getByTestId('item');
  fireEvent.pointerDown(target, pointer(10, 10));
  fireEvent.pointerMove(target, pointer(40, 60));
  await nextFrame();
  const frame = { x: 10, y: 10, width: 30, height: 50, rotation: 0 };
  expect(state.draw.frame).toEqual(frame);
  fireEvent.pointerUp(target, pointer(40, 60));
  expect(onDraw).toHaveBeenCalledExactlyOnceWith(frame);
  expect(state.draw.frame).toBeNull();
  expect(state.selected).toEqual([]);
  expect(onUserDown).toHaveBeenCalledOnce();
  expect(screen.getByTestId('surface').style).toMatchObject({ color: 'red', touchAction: 'none' });
});

it('leaves the press to the selection and drops a live drawing when disabled', async () => {
  const { state, onDraw, update } = setup();
  const target = screen.getByTestId('item');
  fireEvent.pointerDown(target, pointer(10, 10));
  fireEvent.pointerMove(target, pointer(40, 60));
  await nextFrame();
  update({ disabled: true });
  expect(state.draw.frame).toBeNull();
  fireEvent.pointerUp(target, pointer(40, 60));
  expect(onDraw).not.toHaveBeenCalled();
  fireEvent.pointerDown(target, pointer(10, 10));
  expect(state.selected).toEqual(['a']);
});
