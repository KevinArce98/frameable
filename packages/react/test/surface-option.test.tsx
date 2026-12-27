import { fireEvent, render, screen } from '@testing-library/react';
import { useRef, useState } from 'react';
import { expect, it } from 'vitest';
import { Surface, useDraw, useFrame, useGroup, usePinch, useSelection } from '../src';
import type { Frame, SurfaceHandle } from '../src';

const start: Frame = { x: 0, y: 0, width: 100, height: 100, rotation: 0 };
const viewport = { zoom: 2, pan: { x: 50, y: 0 } };

const current = (): Frame => JSON.parse(screen.getByTestId('frame').textContent ?? '');

function useSetup() {
  const surface = useRef<SurfaceHandle>(null);
  const [value, setValue] = useState(start);
  return { surface, value, setValue };
}

function FrameEditor() {
  const { surface, value, setValue } = useSetup();
  const result = useFrame({ frame: value, onChange: setValue, surface });
  return (
    <Surface ref={surface} viewport={viewport}>
      <div data-testid="target" {...result.getDragProps()} />
      <output data-testid="frame">{JSON.stringify(value)}</output>
    </Surface>
  );
}

function GroupEditor() {
  const { surface, value, setValue } = useSetup();
  const group = useGroup({
    items: [{ id: 'a', frame: value }],
    getFrame: item => item.frame,
    onChange: ([update]) => update && setValue(update.frame),
    surface,
  });
  return (
    <Surface ref={surface} viewport={viewport}>
      <div data-testid="target" {...group.getDragProps()} />
      <output data-testid="frame">{JSON.stringify(value)}</output>
    </Surface>
  );
}

function PinchEditor() {
  const { surface, value, setValue } = useSetup();
  const result = usePinch({ frame: value, onChange: setValue, surface });
  return (
    <Surface ref={surface} viewport={viewport}>
      <div data-testid="target" {...result.getPinchProps()} />
      <output data-testid="frame">{JSON.stringify(value)}</output>
    </Surface>
  );
}

const pointer = (pointerId: number, clientX: number, extra: object = {}) => ({
  pointerId,
  clientX,
  clientY: 0,
  button: 0,
  ...extra,
});

it.each([
  ['useFrame', FrameEditor],
  ['useGroup', GroupEditor],
])('%s measures the surface it is given when called above it', (_, Editor) => {
  render(<Editor />);
  const target = screen.getByTestId('target');
  fireEvent.pointerDown(target, pointer(1, 60));
  fireEvent.pointerMove(target, pointer(1, 100));
  fireEvent.pointerUp(target, pointer(1, 100));
  expect(current()).toEqual({ ...start, x: 20 });
});

it('usePinch measures the surface it is given when called above it', () => {
  render(<PinchEditor />);
  const target = screen.getByTestId('target');
  const touch = { pointerType: 'touch' };
  fireEvent.pointerDown(target, pointer(1, 50, { ...touch, isPrimary: true }));
  fireEvent.pointerDown(target, pointer(2, 150, { ...touch, isPrimary: false }));
  fireEvent.pointerMove(target, pointer(1, 90, touch));
  fireEvent.pointerMove(target, pointer(2, 190, touch));
  fireEvent.pointerUp(target, pointer(2, 190, touch));
  expect(current().x).toBeCloseTo(20);
  expect(current().width).toBeCloseTo(100);
});

it('finds the surface that a press lands on when nobody passes it', () => {
  const drawn: Frame[] = [];
  function Editor() {
    const [selected, setSelected] = useState<string[]>([]);
    const [isDrawing, setIsDrawing] = useState(false);
    const [value, setValue] = useState(start);
    const items = [{ id: 'a', frame: value }];
    const selection = useSelection({
      items,
      selected,
      onChange: setSelected,
      getFrame: item => item.frame,
    });
    const draw = useDraw({ onDraw: frame => drawn.push(frame), disabled: !isDrawing });
    const pinch = usePinch({ frame: value, onChange: setValue, disabled: isDrawing });
    return (
      <Surface
        viewport={viewport}
        data-testid="surface"
        {...selection.getSurfaceProps(draw.getDrawProps(pinch.getPinchProps()))}
      >
        <button onClick={() => setIsDrawing(true)}>draw</button>
        <output data-testid="frame">{JSON.stringify(value)}</output>
        <output data-testid="selected">{selected.join()}</output>
      </Surface>
    );
  }
  render(<Editor />);
  const surface = screen.getByTestId('surface');
  fireEvent.pointerDown(surface, pointer(1, 255));
  fireEvent.pointerMove(surface, pointer(1, 252));
  fireEvent.pointerUp(surface, pointer(1, 252));
  expect(screen.getByTestId('selected').textContent).toBe('');
  fireEvent.pointerDown(surface, pointer(1, 255));
  fireEvent.pointerUp(surface, pointer(1, 245));
  expect(screen.getByTestId('selected').textContent).toBe('a');

  const touch = { pointerType: 'touch' };
  fireEvent.pointerDown(surface, pointer(1, 50, { ...touch, isPrimary: true }));
  fireEvent.pointerDown(surface, pointer(2, 150, { ...touch, isPrimary: false }));
  fireEvent.pointerMove(surface, pointer(1, 90, touch));
  fireEvent.pointerMove(surface, pointer(2, 190, touch));
  fireEvent.pointerUp(surface, pointer(2, 190, touch));
  fireEvent.pointerUp(surface, pointer(1, 90, touch));
  expect(current().x).toBeCloseTo(20);

  fireEvent.click(screen.getByText('draw'));
  fireEvent.pointerDown(surface, pointer(1, 60));
  fireEvent.pointerUp(surface, { ...pointer(1, 100), clientY: 20 });
  expect(drawn).toEqual([{ x: 5, y: 0, width: 20, height: 10, rotation: 0 }]);
});
