import { act, fireEvent, render, screen } from '@testing-library/react';
import { useRef, useState } from 'react';
import { beforeAll, expect, it, vi } from 'vitest';
import { Surface, useFrame, useViewport } from '../src';
import type { Frame, SurfaceHandle, Viewport } from '../src';

const start: Frame = { x: 10, y: 10, width: 100, height: 50, rotation: 0 };
const OUTER = { left: 0, top: 0, width: 400, height: 400 };
const INSET = 50;

beforeAll(() => {
  Element.prototype.setPointerCapture = vi.fn<(pointerId: number) => void>();
  Element.prototype.releasePointerCapture = vi.fn<(pointerId: number) => void>();
});

const nextFrame = () =>
  act(async () => {
    await new Promise<void>(resolve => {
      requestAnimationFrame(() => resolve());
    });
  });

const at = (clientX: number, clientY = 200) => ({ pointerId: 1, button: 0, clientX, clientY });

function setup() {
  const state = { frame: start, viewport: {} as Viewport };

  function Layer() {
    const [frame, setFrame] = useState(start);
    const { getDragProps } = useFrame({ frame, onChange: setFrame });
    state.frame = frame;
    return <div data-testid="layer" {...getDragProps()} />;
  }

  function Canvas() {
    const surface = useRef<SurfaceHandle>(null);
    const [viewport, setViewport] = useState<Viewport>({});
    useViewport({ viewport, onChange: setViewport, surface });
    state.viewport = viewport;
    const { x = 0, y = 0 } = viewport.pan ?? {};
    return (
      <Surface ref={surface} viewport={viewport} data-testid="outer">
        <Surface data-testid="inner" data-x={x} data-y={y}>
          <Layer />
        </Surface>
      </Surface>
    );
  }

  render(<Canvas />);
  const outer = screen.getByTestId('outer');
  const inner = screen.getByTestId('inner');
  const rectOf = ({ left, top, width, height }: typeof OUTER) =>
    ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;
  outer.getBoundingClientRect = () => rectOf(OUTER);
  inner.getBoundingClientRect = () =>
    rectOf({
      ...OUTER,
      left: INSET + Number(inner.dataset.x),
      top: INSET + Number(inner.dataset.y),
    });
  const panX = () => state.viewport.pan?.x ?? 0;
  return { state, outer, panX, layer: screen.getByTestId('layer') };
}

it('keeps a frame of a nested surface under the pointer while the outer one pans', async () => {
  const { state, outer, layer } = setup();
  fireEvent.pointerDown(layer, at(200));
  fireEvent.pointerMove(layer, at(210));
  await nextFrame();
  expect(state.frame.x).toBe(start.x + 10);
  fireEvent.wheel(outer, { deltaX: 40, deltaY: 0 });
  expect(state.viewport.pan).toEqual({ x: -40, y: 0 });
  await nextFrame();
  expect(state.frame.x).toBe(start.x + 50);
  fireEvent.pointerUp(layer, at(210));
  expect(state.frame.x).toBe(start.x + 50);
});

it('pans the outer surface when a nested frame reaches its edge', async () => {
  const { state, panX, layer } = setup();
  fireEvent.pointerDown(layer, at(200));
  fireEvent.pointerMove(layer, at(399));
  await vi.waitFor(() => expect(panX()).toBeLessThan(-40), { interval: 10 });
  expect(state.frame.x).toBeCloseTo(start.x + 199 - panX());
  fireEvent.pointerUp(layer, at(399));
  expect(state.frame.x).toBeCloseTo(start.x + 199 - panX());
});
