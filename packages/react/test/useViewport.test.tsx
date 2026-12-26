import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode, useRef, useState } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Surface, useFrame, useViewport } from '../src';
import type { Frame, SurfaceHandle, UseViewportOptions, UseViewportResult, Viewport } from '../src';

const start: Frame = { x: 10, y: 10, width: 100, height: 50, rotation: 0 };

beforeAll(() => {
  Element.prototype.setPointerCapture = vi.fn<(pointerId: number) => void>();
  Element.prototype.releasePointerCapture = vi.fn<(pointerId: number) => void>();
});

type Options = Partial<UseViewportOptions> & { showSurface?: boolean };

function setup(initial: Options = {}) {
  const state = {
    viewport: {} as Viewport,
    frame: start,
    view: {} as UseViewportResult,
    identities: new Set<UseViewportResult['fit']>(),
  };

  function Layer() {
    const [frame, setFrame] = useState(start);
    const { getDragProps } = useFrame({ frame, onChange: setFrame });
    state.frame = frame;
    return <div data-testid="layer" {...getDragProps()} />;
  }

  function Canvas({ showSurface = true, ...options }: Options) {
    const surface = useRef<SurfaceHandle>(null);
    const [viewport, setViewport] = useState<Viewport>({});
    const view = useViewport({ viewport, onChange: setViewport, surface, ...options });
    Object.assign(state, { viewport, view });
    state.identities.add(view.fit);
    return showSurface ? (
      <Surface ref={surface} viewport={viewport} data-testid="surface">
        <Layer />
      </Surface>
    ) : null;
  }

  const element = (options: Options) => (
    <StrictMode>
      <Canvas {...options} />
    </StrictMode>
  );
  const { rerender, unmount } = render(element(initial));
  return { state, unmount, update: (options: Options) => rerender(element(options)) };
}

const wheel = (init: WheelEventInit) => {
  const surface = screen.getByTestId('surface');
  return !fireEvent(surface, new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init }));
};

const middle = { button: 1, pointerId: 1 };

describe('useViewport', () => {
  it('pans and zooms once per event in Strict Mode', () => {
    const { state } = setup();
    expect(wheel({ deltaX: 5, deltaY: 20 })).toBe(true);
    expect(state.viewport).toEqual({ zoom: 1, pan: { x: -5, y: -20 } });
    wheel({ deltaY: -10, ctrlKey: true });
    expect(state.viewport.zoom).toBeCloseTo(Math.exp(0.1));
  });

  it('adds up wheel events of one batch', () => {
    const { state } = setup();
    act(() => {
      wheel({ deltaY: 10 });
      wheel({ deltaY: 10 });
      wheel({ deltaY: 10 });
    });
    expect(state.viewport.pan).toEqual({ x: 0, y: -30 });
  });

  it('reports the pan state and keeps its functions stable', () => {
    const { state } = setup();
    expect(state.view.panState).toBe('idle');
    fireEvent.keyDown(document.body, { key: ' ' });
    expect(state.view.panState).toBe('ready');
    fireEvent.keyUp(document.body, { key: ' ' });
    fireEvent.pointerDown(screen.getByTestId('layer'), { ...middle, clientX: 0, clientY: 0 });
    expect(state.view.panState).toBe('panning');
    fireEvent.pointerMove(window, { ...middle, clientX: 30, clientY: 10 });
    fireEvent.pointerUp(window, middle);
    expect(state.view.panState).toBe('idle');
    expect(state.viewport.pan).toEqual({ x: 30, y: 10 });
    expect(state.frame).toEqual(start);
    expect(state.identities.size).toBeLessThanOrEqual(2);
  });

  it('cancels a pan when it is disabled', () => {
    const { state, update } = setup();
    fireEvent.pointerDown(screen.getByTestId('surface'), { ...middle, clientX: 0, clientY: 0 });
    update({ disabled: true });
    expect(state.view.panState).toBe('idle');
    fireEvent.pointerMove(window, { ...middle, clientX: 30, clientY: 10 });
    expect(wheel({ deltaY: 10 })).toBe(false);
    expect(state.viewport).toEqual({});
  });

  it('connects to a surface that appears later and lets go when it leaves', () => {
    const { state, update, unmount } = setup({ showSurface: false });
    update({ showSurface: true });
    expect(wheel({ deltaY: 10 })).toBe(true);
    const old = screen.getByTestId('surface');
    update({ showSurface: false });
    fireEvent.wheel(old, { deltaY: 10 });
    expect(state.viewport.pan).toEqual({ x: 0, y: -10 });
    update({ showSurface: true });
    const surface = screen.getByTestId('surface');
    unmount();
    expect(fireEvent.wheel(surface, { deltaY: 10 })).toBe(true);
  });

  it('zooms and fits from code within its limits', () => {
    const { state } = setup({ maxZoom: 4 });
    act(() => state.view.zoomTo(2));
    expect(state.viewport.zoom).toBe(2);
    const surface = screen.getByTestId('surface');
    Object.defineProperty(surface, 'clientWidth', { value: 400 });
    Object.defineProperty(surface, 'clientHeight', { value: 400 });
    act(() => state.view.fit(start));
    expect(state.viewport).toEqual({ zoom: 4, pan: { x: -40, y: 60 } });
    act(() => state.view.fit([start], { maxZoom: 1 }));
    expect(state.viewport.zoom).toBe(1);
  });

  it('works inside a Surface without the surface option', () => {
    let viewport: Viewport = {};
    function Controls() {
      const [value, setValue] = useState<Viewport>({});
      useViewport({ viewport: value, onChange: setValue });
      viewport = value;
      return null;
    }
    render(
      <Surface data-testid="surface">
        <Controls />
      </Surface>
    );
    wheel({ deltaY: 10 });
    expect(viewport.pan).toEqual({ x: 0, y: -10 });
  });

  it('pans at the edge while a frame is dragged', async () => {
    const { state } = setup();
    const surface = screen.getByTestId('surface');
    surface.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 400, bottom: 400, width: 400, height: 400 }) as DOMRect;
    const layer = screen.getByTestId('layer');
    const at = (clientX: number) => ({ pointerId: 1, button: 0, clientX, clientY: 200 });
    fireEvent.pointerDown(layer, at(200));
    fireEvent.pointerMove(layer, at(399));
    await vi.waitFor(() => expect(state.viewport.pan?.x).toBeLessThan(-40), { interval: 10 });
    fireEvent.pointerUp(layer, at(399));
    expect(state.frame.x).toBeGreaterThan(start.x + 199 + 20);
    expect(state.frame.y).toBe(start.y);
  });
});

it('passes the bounds, the shortcuts and an animation on to the viewport', async () => {
  const bounds: Frame = { x: 0, y: 0, width: 500, height: 500, rotation: 0 };
  const { state, update } = setup({ bounds });
  const surface = screen.getByTestId('surface');
  surface.getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: 400, bottom: 400, width: 400, height: 400 }) as DOMRect;
  Object.defineProperty(surface, 'clientWidth', { value: 400 });
  Object.defineProperty(surface, 'clientHeight', { value: 400 });
  wheel({ deltaX: 900, deltaY: -10 });
  expect(state.viewport.pan).toEqual({ x: -100, y: 0 });
  fireEvent.keyDown(surface, { key: '+', ctrlKey: true });
  expect(state.viewport.zoom).toBe(1.25);
  update({ bounds, shortcuts: false });
  fireEvent.keyDown(surface, { key: '+', ctrlKey: true });
  expect(state.viewport.zoom).toBe(1.25);
  act(() => state.view.zoomTo(2, undefined, { duration: 60 }));
  expect(state.viewport.zoom).toBe(1.25);
  await vi.waitFor(() => expect(state.viewport.zoom).toBe(2), { interval: 10 });
});

it('passes the wheel mode, drag to pan and reveal on to the viewport', () => {
  const { state, update } = setup({ wheel: false });
  expect(wheel({ deltaY: 10 })).toBe(false);
  update({ wheel: 'zoom', panOnDrag: 'background' });
  expect(wheel({ deltaY: -10 })).toBe(true);
  expect(state.viewport.zoom).toBeCloseTo(Math.exp(0.1));
  expect(state.view.panState).toBe('idle');
  update({ panOnDrag: true });
  expect(state.view.panState).toBe('ready');
  act(() => state.view.zoomTo(1));

  const surface = screen.getByTestId('surface');
  Object.defineProperty(surface, 'clientWidth', { value: 400 });
  Object.defineProperty(surface, 'clientHeight', { value: 400 });
  act(() => state.view.reveal({ ...start, x: 500 }, { padding: { right: 10 } }));
  const { x, y } = state.viewport.pan ?? { x: 0, y: 0 };
  expect(x).toBeCloseTo(-210);
  const press = { button: 0, pointerId: 1 };
  fireEvent.pointerDown(screen.getByTestId('layer'), { ...press, clientX: 0, clientY: 0 });
  expect(state.view.panState).toBe('panning');
  fireEvent.pointerMove(window, { ...press, clientX: 30, clientY: 10 });
  fireEvent.pointerUp(window, press);
  expect(state.view.panState).toBe('ready');
  expect(state.viewport.pan?.x).toBeCloseTo(x + 30);
  expect(state.viewport.pan?.y).toBeCloseTo(y + 10);
  expect(state.frame).toEqual(start);
});
