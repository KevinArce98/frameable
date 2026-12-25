import { act, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { createRef, useImperativeHandle, useState } from 'react';
import type { RefObject } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Surface, toStyle, useFrame, usePinch, useSelection } from '../src';
import type {
  Constraints,
  Frame,
  SurfaceHandle,
  Transaction,
  UsePinchResult,
  Viewport,
} from '../src';

const initial: Frame = { x: 100, y: 100, width: 100, height: 100, rotation: 0 };

type EditorProps = {
  onDrag?: (t: Transaction) => void;
  onPinch?: (t: Transaction) => void;
  onChange?: (frame: Frame) => void;
  onRender?: (frame: Frame) => void;
  constraints?: Constraints;
  disabled?: boolean;
  initialSelected?: string[];
  pinchRef?: RefObject<UsePinchResult | null>;
};

function Editor({
  onDrag,
  onPinch,
  onChange,
  onRender,
  constraints,
  disabled = false,
  initialSelected = [],
  pinchRef,
}: EditorProps) {
  const [frame, setFrame] = useState(initial);
  const [selected, setSelected] = useState(initialSelected);
  const change = (next: Frame) => {
    setFrame(next);
    onChange?.(next);
  };
  const drag = useFrame({ frame, onChange: change, ...(onDrag ? { onTransaction: onDrag } : {}) });
  const selection = useSelection({
    items: [
      { id: 'a', frame },
      { id: 'b', frame: { ...frame, x: 400 } },
    ],
    selected,
    onChange: setSelected,
    getFrame: item => item.frame,
  });
  const pinch = usePinch({
    frame,
    onChange: change,
    disabled,
    controller: [selection, drag],
    ...(onPinch ? { onTransaction: onPinch } : {}),
    ...(constraints ? { constraints } : {}),
  });
  useImperativeHandle(pinchRef, () => pinch);
  onRender?.(frame);
  return (
    <div data-testid="wrapper" {...pinch.getPinchProps()}>
      <div data-testid="surface" {...selection.getSurfaceProps()}>
        <div {...selection.getItemProps('a')}>
          <div
            data-testid="box"
            {...drag.getDragProps()}
            style={{ ...toStyle(frame), touchAction: 'none' }}
          />
        </div>
      </div>
      <output data-testid="active">{String(pinch.isActive)}</output>
      <output data-testid="marquee">{selection.marquee ? 'visible' : 'hidden'}</output>
      <output data-testid="ids">{selected.join()}</output>
      <output data-testid="frame">{JSON.stringify(frame)}</output>
    </div>
  );
}

const box = () => screen.getByTestId('box');
const current = (): Frame => JSON.parse(screen.getByTestId('frame').textContent ?? '');
const text = (id: string) => screen.getByTestId(id).textContent;

const finger = (pointerId: number, clientX: number, clientY: number, extra: object = {}) => ({
  pointerId,
  pointerType: 'touch',
  button: 0,
  clientX,
  clientY,
  ...extra,
});

const nextFrame = () =>
  act(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));

function putTwoFingers(target: Element = box()) {
  fireEvent.pointerDown(target, finger(1, 100, 150));
  fireEvent.pointerDown(target, finger(2, 200, 150));
}

async function spread() {
  fireEvent.pointerMove(box(), finger(1, 50, 150));
  fireEvent.pointerMove(box(), finger(2, 250, 150));
  await nextFrame();
}

const spreadFrame: Frame = { x: 50, y: 50, width: 200, height: 200, rotation: 0 };

function setup(props: EditorProps = {}) {
  const onDrag = vi.fn<(t: Transaction) => void>();
  const onPinch = vi.fn<(t: Transaction) => void>();
  const onChange = vi.fn<(frame: Frame) => void>();
  const pinchRef = createRef<UsePinchResult>();
  const all = { onDrag, onPinch, onChange, pinchRef, ...props };
  const view = render(<Editor {...all} />);
  return {
    onDrag,
    onPinch,
    onChange,
    pinchRef,
    unmount: view.unmount,
    update: (next: EditorProps) => view.rerender(<Editor {...all} {...next} />),
  };
}

const phases = (spy: { mock: { calls: [Transaction][] } }) =>
  spy.mock.calls.map(([{ kind, phase }]) => `${kind} ${phase}`);

const setPointerCapture = vi.fn();

beforeEach(() => {
  setPointerCapture.mockClear();
  HTMLElement.prototype.setPointerCapture = setPointerCapture;
  HTMLElement.prototype.releasePointerCapture = vi.fn();
});

describe('usePinch gesture', () => {
  it('lets a single finger drag through useFrame', async () => {
    const { onDrag, onPinch } = setup();
    fireEvent.pointerDown(box(), finger(1, 150, 150));
    fireEvent.pointerMove(box(), finger(1, 170, 150));
    await nextFrame();
    fireEvent.pointerUp(box(), finger(1, 170, 150));
    expect(current().x).toBe(120);
    expect(phases(onDrag)).toEqual(['move start', 'move update', 'move end']);
    expect(onPinch).not.toHaveBeenCalled();
  });

  it('resizes the frame around the fingers and reports pinch transactions', async () => {
    const { onPinch } = setup();
    putTwoFingers();
    expect(text('active')).toBe('false');
    await spread();
    expect(text('active')).toBe('true');
    expect(onPinch.mock.calls[0]?.[0]).toMatchObject({
      kind: 'pinch',
      phase: 'start',
      source: 'pointer',
      initial,
      frame: initial,
      delta: {},
    });
    expect(current()).toEqual(spreadFrame);
    fireEvent.pointerUp(box(), finger(2, 250, 150));
    expect(text('active')).toBe('false');
    expect(phases(onPinch)).toEqual(['pinch start', 'pinch update', 'pinch end']);
    expect(onPinch.mock.lastCall?.[0]).toMatchObject({
      initial,
      frame: spreadFrame,
      delta: { x: -50, y: -50, width: 100, height: 100 },
    });
    expect(new Set(onPinch.mock.calls.map(([t]) => t.id)).size).toBe(1);
  });

  it('moves and rotates with the fingers', async () => {
    setup();
    putTwoFingers();
    fireEvent.pointerMove(box(), finger(1, 170, 100));
    fireEvent.pointerMove(box(), finger(2, 170, 200));
    await nextFrame();
    const frame = current();
    expect(frame.rotation).toBeCloseTo(90);
    expect(frame.x).toBeCloseTo(120);
    expect(frame.y).toBeCloseTo(100);
    expect(frame.width).toBeCloseTo(100);
  });

  it('applies the constraints', async () => {
    setup({ constraints: { maxWidth: 150 } });
    putTwoFingers();
    await spread();
    expect(current()).toMatchObject({ width: 150, height: 150 });
  });

  it('applies both fingers once per animation frame', async () => {
    const { onChange, onPinch } = setup();
    putTwoFingers();
    onChange.mockClear();
    fireEvent.pointerMove(box(), finger(1, 90, 150));
    fireEvent.pointerMove(box(), finger(2, 220, 150));
    await spread();
    expect(onChange.mock.calls).toEqual([[spreadFrame]]);
    expect(phases(onPinch)).toEqual(['pinch start', 'pinch update']);
  });

  it('ends with the position of the release when no frame has run', () => {
    const { onPinch } = setup();
    putTwoFingers();
    fireEvent.pointerMove(box(), finger(1, 50, 150));
    fireEvent.pointerUp(box(), finger(2, 250, 150));
    expect(current()).toEqual(spreadFrame);
    expect(phases(onPinch)).toEqual(['pinch start', 'pinch end']);
  });

  it('leaves the frame untouched when the fingers do not move', () => {
    const { onPinch } = setup({ constraints: { minWidth: 300 } });
    putTwoFingers();
    fireEvent.pointerUp(box(), finger(1, 100, 150));
    expect(current()).toEqual(initial);
    expect(onPinch).not.toHaveBeenCalled();
  });

  it('captures both pointers and prevents the default of the second press', () => {
    setup();
    fireEvent.pointerDown(box(), finger(1, 100, 150));
    setPointerCapture.mockClear();
    const press = createEvent.pointerDown(box(), finger(2, 200, 150));
    fireEvent(box(), press);
    expect(press.defaultPrevented).toBe(true);
    expect(setPointerCapture.mock.calls).toEqual([[1], [2]]);
    expect(setPointerCapture.mock.contexts).toEqual([
      screen.getByTestId('wrapper'),
      screen.getByTestId('wrapper'),
    ]);
  });

  it('disables native touch gestures and keeps its callbacks stable', () => {
    const { pinchRef, update } = setup();
    const before = pinchRef.current;
    expect(before?.getPinchProps().style).toEqual({ touchAction: 'none' });
    update({ constraints: { minWidth: 1 } });
    expect(pinchRef.current?.cancel).toBe(before?.cancel);
    expect(pinchRef.current?.getPinchProps).toBe(before?.getPinchProps);
  });

  it('accepts a pen and ignores the mouse', () => {
    const { onPinch } = setup();
    fireEvent.pointerDown(box(), finger(1, 100, 150));
    fireEvent.pointerDown(box(), finger(2, 200, 150, { pointerType: 'mouse' }));
    expect(onPinch).not.toHaveBeenCalled();
    fireEvent.pointerDown(box(), finger(3, 200, 150, { pointerType: 'pen' }));
    fireEvent.pointerUp(box(), finger(3, 250, 150));
    expect(phases(onPinch)).toEqual(['pinch start', 'pinch end']);
  });

  it.each<[string, EditorProps]>([
    ['disabled', { disabled: true }],
    ['no operation is allowed', { constraints: { operations: [] } }],
  ])('does nothing when %s', async (_, props) => {
    const { onDrag, onPinch } = setup(props);
    putTwoFingers();
    await spread();
    expect(onPinch).not.toHaveBeenCalled();
    expect(phases(onDrag)).toEqual(['move start', 'move update']);
    expect(current().x).toBe(50);
  });
});

describe('usePinch taking over a live interaction', () => {
  async function dragThenPinch(props: EditorProps = {}) {
    const result = setup(props);
    fireEvent.pointerDown(box(), finger(1, 100, 150));
    fireEvent.pointerMove(box(), finger(1, 130, 150));
    await nextFrame();
    expect(current().x).toBe(130);
    result.onChange.mockClear();
    fireEvent.pointerDown(box(), finger(2, 230, 150));
    return result;
  }

  it('cancels the drag without a visible jump and keeps its initial frame', async () => {
    const rendered: number[] = [];
    const { onChange, onDrag, onPinch } = await dragThenPinch({
      onRender: frame => rendered.push(frame.x),
    });
    expect(phases(onDrag)).toEqual(['move start', 'move update', 'move cancel']);
    expect(onChange.mock.calls.map(([frame]) => frame.x)).toEqual([100, 130]);
    expect(current().x).toBe(130);
    expect(rendered.slice(rendered.indexOf(130))).not.toContain(100);
    expect(onPinch.mock.lastCall?.[0]).toMatchObject({
      phase: 'start',
      initial,
      frame: { ...initial, x: 130 },
      delta: { x: 30 },
    });
  });

  it('continues from the current frame', async () => {
    const { onPinch } = await dragThenPinch();
    fireEvent.pointerMove(box(), finger(2, 330, 150));
    await nextFrame();
    expect(current()).toEqual({ x: 130, y: 50, width: 200, height: 200, rotation: 0 });
    expect(onPinch.mock.lastCall?.[0].initial).toEqual(initial);
  });

  it('restores the frame from before the drag when it is canceled', async () => {
    const { pinchRef } = await dragThenPinch();
    act(() => pinchRef.current?.cancel());
    expect(current()).toEqual(initial);
  });

  it('does not report a change when no controller was live', () => {
    const { onChange, onDrag } = setup();
    const surface = screen.getByTestId('surface');
    putTwoFingers(surface);
    expect(onDrag).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('cancels a live marquee', async () => {
    const { onPinch } = setup({ initialSelected: ['b'] });
    const surface = screen.getByTestId('surface');
    fireEvent.pointerDown(surface, finger(1, 0, 0));
    fireEvent.pointerMove(surface, finger(1, 150, 150));
    await nextFrame();
    expect(text('marquee')).toBe('visible');
    expect(text('ids')).toBe('a');
    fireEvent.pointerDown(surface, finger(2, 300, 300));
    expect(text('marquee')).toBe('hidden');
    expect(text('ids')).toBe('b');
    fireEvent.pointerUp(surface, finger(2, 350, 300));
    expect(phases(onPinch)).toEqual(['pinch start', 'pinch end']);
  });

  it('aborts the pending click of a multi selection', () => {
    setup({ initialSelected: ['a', 'b'] });
    putTwoFingers();
    fireEvent.pointerUp(box(), finger(1, 100, 150));
    fireEvent.pointerUp(box(), finger(2, 200, 150));
    expect(text('ids')).toBe('a,b');
  });

  it('accepts a single controller', () => {
    const cancel = vi.fn();
    function Single() {
      const pinch = usePinch({ frame: initial, onChange: () => {}, controller: { cancel } });
      return <div data-testid="box" {...pinch.getPinchProps()} />;
    }
    render(<Single />);
    putTwoFingers();
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});

describe('usePinch leftover and extra fingers', () => {
  it('ignores the remaining finger until it lifts', async () => {
    const { onChange, onDrag, onPinch } = setup();
    putTwoFingers();
    await spread();
    fireEvent.pointerUp(box(), finger(2, 250, 150));
    onChange.mockClear();
    onDrag.mockClear();
    onPinch.mockClear();
    const reached = vi.fn();
    box().addEventListener('pointermove', reached);
    box().addEventListener('pointerup', reached);
    fireEvent.pointerMove(box(), finger(1, 300, 300));
    await nextFrame();
    fireEvent.pointerUp(box(), finger(1, 300, 300));
    expect(reached).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
    expect(onDrag).not.toHaveBeenCalled();
    expect(onPinch).not.toHaveBeenCalled();
    fireEvent.pointerDown(box(), finger(1, 100, 100));
    fireEvent.pointerMove(box(), finger(1, 109, 100));
    expect(phases(onDrag)).toEqual(['move start']);
  });

  it('ignores a third finger from its press to its release', async () => {
    const { onDrag, onPinch } = setup();
    putTwoFingers();
    onDrag.mockClear();
    const reached = vi.fn();
    box().addEventListener('pointerdown', reached);
    box().addEventListener('pointermove', reached);
    box().addEventListener('pointerup', reached);
    fireEvent.pointerDown(box(), finger(3, 500, 500));
    fireEvent.pointerMove(box(), finger(3, 600, 600));
    await spread();
    expect(current()).toEqual(spreadFrame);
    fireEvent.pointerUp(box(), finger(1, 50, 150));
    fireEvent.pointerUp(box(), finger(2, 250, 150));
    fireEvent.pointerMove(box(), finger(3, 700, 700));
    fireEvent.pointerUp(box(), finger(3, 700, 700));
    expect(reached).not.toHaveBeenCalled();
    expect(onDrag).not.toHaveBeenCalled();
    expect(phases(onPinch)).toEqual(['pinch start', 'pinch update', 'pinch end']);
  });

  it('pinches again with two new fingers', async () => {
    const { onPinch } = setup();
    putTwoFingers();
    await spread();
    fireEvent.pointerUp(box(), finger(1, 100, 150));
    fireEvent.pointerUp(box(), finger(2, 200, 150));
    putTwoFingers();
    await spread();
    expect(phases(onPinch).filter(phase => phase === 'pinch start')).toHaveLength(2);
  });

  it('forgets a first finger whose release was lost', () => {
    const { onPinch } = setup();
    fireEvent.pointerDown(box(), finger(1, 100, 150, { isPrimary: true }));
    fireEvent.pointerDown(box(), finger(2, 200, 150, { isPrimary: true }));
    expect(onPinch).not.toHaveBeenCalled();
    fireEvent.pointerDown(box(), finger(3, 200, 150));
    fireEvent.pointerUp(box(), finger(3, 250, 150));
    expect(phases(onPinch)).toEqual(['pinch start', 'pinch end']);
  });

  it('pairs a primary pen with a primary finger', () => {
    const { onPinch } = setup();
    fireEvent.pointerDown(box(), finger(1, 100, 150, { pointerType: 'pen', isPrimary: true }));
    fireEvent.pointerDown(box(), finger(2, 200, 150, { isPrimary: true }));
    fireEvent.pointerUp(box(), finger(2, 250, 150));
    expect(phases(onPinch)).toEqual(['pinch start', 'pinch end']);
  });

  it('cancels a pinch whose releases were lost instead of blocking new presses', async () => {
    const { onDrag, onPinch } = setup();
    putTwoFingers();
    await spread();
    onDrag.mockClear();
    fireEvent.pointerDown(box(), finger(5, 100, 150, { isPrimary: true }));
    fireEvent.pointerMove(box(), finger(5, 120, 150));
    expect(phases(onPinch)).toEqual(['pinch start', 'pinch update', 'pinch cancel']);
    expect(phases(onDrag)).toEqual(['move start']);
  });
});

describe('usePinch cancellation', () => {
  it.each<[string, (result: ReturnType<typeof setup>) => void]>([
    ['Escape', () => fireEvent.keyDown(window, { key: 'Escape' })],
    ['pointercancel', () => fireEvent.pointerCancel(box(), finger(1, 0, 0))],
    ['cancel()', ({ pinchRef }) => act(() => pinchRef.current?.cancel())],
    ['disable', ({ update }) => update({ disabled: true })],
  ])('restores the initial frame on %s and ignores both fingers', async (_, cancel) => {
    const result = setup();
    putTwoFingers();
    await spread();
    result.onDrag.mockClear();
    cancel(result);
    expect(current()).toEqual(initial);
    expect(text('active')).toBe('false');
    fireEvent.pointerMove(box(), finger(2, 400, 400));
    fireEvent.pointerUp(box(), finger(2, 400, 400));
    fireEvent.pointerUp(box(), finger(1, 0, 0));
    await nextFrame();
    expect(current()).toEqual(initial);
    expect(result.onDrag).not.toHaveBeenCalled();
    expect(phases(result.onPinch)).toEqual(['pinch start', 'pinch update', 'pinch cancel']);
  });

  it('removes its key listener when it ends', () => {
    const keydowns = (spy: { mock: { calls: unknown[][] } }) =>
      spy.mock.calls.filter(([type]) => type === 'keydown').map(([, listener]) => listener);
    setup();
    const added = vi.spyOn(window, 'addEventListener');
    const removed = vi.spyOn(window, 'removeEventListener');
    putTwoFingers(screen.getByTestId('wrapper'));
    fireEvent.pointerUp(box(), finger(1, 100, 150));
    expect(keydowns(added)).toHaveLength(1);
    expect(keydowns(removed)).toEqual(keydowns(added));
    added.mockRestore();
    removed.mockRestore();
  });

  it('cancels on unmount', async () => {
    const { onChange, onPinch, unmount } = setup();
    putTwoFingers();
    fireEvent.pointerMove(box(), finger(2, 250, 150));
    await nextFrame();
    unmount();
    expect(onChange).toHaveBeenLastCalledWith(initial);
    expect(phases(onPinch)).toEqual(['pinch start', 'pinch update', 'pinch cancel']);
  });

  it('does nothing when it is idle', () => {
    const { onChange, onPinch, pinchRef } = setup();
    act(() => pinchRef.current?.cancel());
    expect(onChange).not.toHaveBeenCalled();
    expect(onPinch).not.toHaveBeenCalled();
  });
});

describe('usePinch in a Surface', () => {
  let surfaceRef: RefObject<SurfaceHandle | null>;
  const unsubscribed = vi.fn();
  const subscribed = vi.fn();

  function setupSurface(viewport: Viewport) {
    surfaceRef = createRef<SurfaceHandle>();
    const tree = (next: Viewport) => (
      <Surface ref={surfaceRef} viewport={next}>
        <Editor />
      </Surface>
    );
    const { rerender } = render(tree(viewport));
    const handle = surfaceRef.current as SurfaceHandle;
    const { subscribe } = handle;
    vi.spyOn(handle, 'subscribe').mockImplementation(listener => {
      const unsubscribe = subscribe(listener);
      subscribed();
      return () => {
        unsubscribed();
        unsubscribe();
      };
    });
    return { update: (next: Viewport) => rerender(tree(next)) };
  }

  afterEach(() => {
    subscribed.mockClear();
    unsubscribed.mockClear();
  });

  it('works in surface coordinates', async () => {
    setupSurface({ zoom: 2, pan: { x: 10, y: 0 } });
    const surface = screen.getByTestId('surface');
    fireEvent.pointerDown(surface, finger(1, 210, 300));
    fireEvent.pointerDown(surface, finger(2, 410, 300));
    fireEvent.pointerMove(surface, finger(1, 110, 300));
    fireEvent.pointerMove(surface, finger(2, 510, 300));
    await nextFrame();
    expect(current()).toEqual(spreadFrame);
  });

  it('follows the fingers when the viewport changes under them', async () => {
    const { update } = setupSurface({ zoom: 1 });
    putTwoFingers(screen.getByTestId('surface'));
    update({ zoom: 0.5 });
    await nextFrame();
    expect(current()).toEqual({ x: 200, y: 200, width: 200, height: 200, rotation: 0 });
  });

  it.each([
    ['the end', () => fireEvent.pointerUp(screen.getByTestId('surface'), finger(1, 100, 150))],
    ['a cancel', () => fireEvent.keyDown(window, { key: 'Escape' })],
  ])('stops listening to the surface after %s', (_, stop) => {
    setupSurface({ zoom: 1 });
    putTwoFingers(screen.getByTestId('surface'));
    const live = subscribed.mock.calls.length - unsubscribed.mock.calls.length;
    expect(live).toBe(1);
    stop();
    expect(unsubscribed.mock.calls.length).toBe(subscribed.mock.calls.length);
  });
});
