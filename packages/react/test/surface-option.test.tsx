import { fireEvent, render, screen } from '@testing-library/react';
import { useRef, useState } from 'react';
import { beforeAll, expect, it, vi } from 'vitest';
import { Surface, useFrame, useGroup, usePinch } from '../src';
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

beforeAll(() => {
  HTMLElement.prototype.setPointerCapture = vi.fn();
  HTMLElement.prototype.releasePointerCapture = vi.fn();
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
