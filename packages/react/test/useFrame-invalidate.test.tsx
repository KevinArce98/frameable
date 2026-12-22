import { act, fireEvent, render, screen } from '@testing-library/react';
import { createRef, useState } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Surface, useFrame } from '../src';
import type { Frame, SurfaceHandle, Transaction, UseFrameOptions, Viewport } from '../src';

const start: Frame = { x: 10, y: 10, width: 100, height: 50, rotation: 0 };

type BoxOptions = Omit<UseFrameOptions, 'frame' | 'onChange' | 'onTransaction'>;

function setup(initialViewport: Viewport = {}) {
  const surface = createRef<SurfaceHandle>();
  const onFrame = vi.fn<(frame: Frame) => void>();
  const onTransaction = vi.fn<(transaction: Transaction) => void>();
  const state = { frame: start, cancel: () => {} };

  function Box(options: BoxOptions) {
    const [frame, setFrame] = useState(start);
    const result = useFrame({
      ...options,
      frame,
      onTransaction,
      onChange: next => {
        onFrame(next);
        setFrame(next);
      },
    });
    state.frame = result.frame;
    state.cancel = result.cancel;
    return (
      <div data-testid="box" {...result.getKeyboardProps()} {...result.getDragProps()}>
        <span data-testid="handle" {...result.getHandleProps('e')} />
      </div>
    );
  }

  const element = (viewport: Viewport, options: BoxOptions = {}) => (
    <div data-testid="scroller">
      <Surface ref={surface} viewport={viewport}>
        <Box {...options} />
      </Surface>
    </div>
  );
  const view = render(element(initialViewport));
  const handle = surface.current as SurfaceHandle;
  const offset = { left: 0, top: 0 };
  (handle.element() as HTMLElement).getBoundingClientRect = () =>
    ({ ...offset, width: 0, height: 0 }) as DOMRect;

  const listeners = { live: 0 };
  const { subscribe } = handle;
  handle.subscribe = listener => {
    const unsubscribe = subscribe(listener);
    listeners.live += 1;
    return () => {
      listeners.live -= 1;
      unsubscribe();
    };
  };

  return {
    state,
    offset,
    handle,
    listeners,
    onFrame,
    box: screen.getByTestId('box'),
    unmount: view.unmount,
    update: (viewport: Viewport, options?: BoxOptions) => view.rerender(element(viewport, options)),
    phases: () => onTransaction.mock.calls.map(([transaction]) => transaction.phase),
  };
}

const nextFrame = () =>
  act(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));

const pointer = (clientX: number, clientY: number) => ({
  pointerId: 1,
  button: 0,
  clientX,
  clientY,
});

describe('surface changes during an interaction', () => {
  beforeAll(() => {
    HTMLElement.prototype.setPointerCapture = vi.fn();
    HTMLElement.prototype.releasePointerCapture = vi.fn();
  });

  it('keeps the frame under a still pointer when an ancestor scrolls', async () => {
    const { state, offset, box, phases } = setup();
    fireEvent.pointerDown(box, pointer(0, 0));
    fireEvent.pointerMove(box, pointer(30, 0));
    await nextFrame();
    expect(state.frame.x).toBe(40);
    offset.left = -50;
    fireEvent.scroll(screen.getByTestId('scroller'));
    await nextFrame();
    expect(state.frame.x).toBe(90);
    fireEvent.pointerUp(box, pointer(30, 0));
    expect(state.frame.x).toBe(90);
    expect(phases()).toEqual(['start', 'update', 'update', 'end']);
  });

  it('measures again when the app invalidates the surface', async () => {
    const { state, offset, handle, box } = setup();
    fireEvent.pointerDown(box, pointer(0, 0));
    fireEvent.pointerMove(box, pointer(0, 30));
    offset.top = -20;
    act(() => handle.invalidate());
    await nextFrame();
    expect(state.frame).toMatchObject({ x: 10, y: 60 });
  });

  it.each<[string, Viewport, number]>([
    ['pans', { pan: { x: -50, y: 0 } }, 90],
    ['zooms', { zoom: 2 }, 25],
  ])('follows the pointer when the viewport %s', async (_name, viewport, x) => {
    const { state, update, box } = setup();
    fireEvent.pointerDown(box, pointer(0, 0));
    fireEvent.pointerMove(box, pointer(30, 0));
    await nextFrame();
    update(viewport);
    await nextFrame();
    expect(state.frame.x).toBe(x);
  });

  it('follows the pointer while resizing', async () => {
    const { state, offset, handle } = setup();
    const resizeHandle = screen.getByTestId('handle');
    fireEvent.pointerDown(resizeHandle, pointer(110, 20));
    fireEvent.pointerMove(resizeHandle, pointer(120, 20));
    offset.left = -15;
    act(() => handle.invalidate());
    await nextFrame();
    expect(state.frame).toMatchObject({ x: 10, width: 125 });
  });

  it('stays silent until the pointer crosses the drag threshold', async () => {
    const { state, offset, handle, box, onFrame, phases } = setup();
    fireEvent.pointerDown(box, pointer(0, 0));
    fireEvent.pointerMove(box, pointer(2, 0));
    offset.left = -50;
    act(() => handle.invalidate());
    await nextFrame();
    expect(phases()).toEqual(['start']);
    expect(onFrame).not.toHaveBeenCalled();
    fireEvent.pointerMove(box, pointer(5, 0));
    await nextFrame();
    expect(state.frame.x).toBe(65);
  });

  it('is still a click when only the surface moved', () => {
    const { offset, handle, box, onFrame } = setup();
    fireEvent.pointerDown(box, pointer(0, 0));
    offset.left = -50;
    act(() => handle.invalidate());
    fireEvent.pointerUp(box, pointer(0, 0));
    expect(onFrame.mock.calls).toEqual([[start]]);
  });

  it('measures the drag threshold in screen pixels', async () => {
    const { state, box, onFrame } = setup({ zoom: 4 });
    fireEvent.pointerDown(box, pointer(0, 0));
    fireEvent.pointerMove(box, pointer(2, 0));
    await nextFrame();
    expect(onFrame).not.toHaveBeenCalled();
    fireEvent.pointerMove(box, pointer(4, 0));
    await nextFrame();
    expect(state.frame.x).toBe(11);
  });

  it('subscribes only while a pointer interaction is live', () => {
    const { listeners, box } = setup();
    expect(listeners.live).toBe(0);
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(listeners.live).toBe(0);
    fireEvent.pointerDown(box, pointer(0, 0));
    expect(listeners.live).toBe(1);
  });

  it.each<[string, (harness: ReturnType<typeof setup>) => void]>([
    ['the pointer is released', ({ box }) => fireEvent.pointerUp(box, pointer(30, 0))],
    ['the pointer is cancelled', ({ box }) => fireEvent.pointerCancel(box, pointer(30, 0))],
    ['Escape is pressed', () => fireEvent.keyDown(window, { key: 'Escape' })],
    ['cancel() is called', ({ state }) => act(() => state.cancel())],
    ['it becomes disabled', ({ update }) => update({}, { disabled: true })],
    ['it unmounts', ({ unmount }) => unmount()],
  ])('unsubscribes when %s', async (_name, finish) => {
    const harness = setup();
    fireEvent.pointerDown(harness.box, pointer(0, 0));
    fireEvent.pointerMove(harness.box, pointer(30, 0));
    expect(harness.listeners.live).toBe(1);
    finish(harness);
    expect(harness.listeners.live).toBe(0);
    const emitted = harness.phases().length;
    harness.handle.invalidate();
    await nextFrame();
    expect(harness.phases()).toHaveLength(emitted);
  });
});
