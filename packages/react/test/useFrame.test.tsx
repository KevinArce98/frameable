import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Surface, aabb, snapToFrames, snapToGrid, useFrame } from '../src';
import type {
  Frame,
  Guide,
  SnapContext,
  Snapper,
  Transaction,
  UseFrameOptions,
  UseFrameResult,
} from '../src';

const start: Frame = { x: 10, y: 10, width: 100, height: 50, rotation: 0 };

function Harness({
  initial = start,
  expose,
  exposeResult,
  onFrame,
  children,
  ...options
}: Omit<UseFrameOptions, 'frame' | 'onChange'> & {
  initial?: Frame;
  expose?: (frame: Frame) => void;
  exposeResult?: (result: UseFrameResult) => void;
  onFrame?: (frame: Frame) => void;
  children?: ReactNode;
}) {
  const [frame, setFrame] = useState(initial);
  const f = useFrame({
    ...options,
    frame,
    onChange: next => {
      setFrame(next);
      onFrame?.(next);
    },
  });
  expose?.(f.frame);
  exposeResult?.(f);
  return (
    <Surface>
      <div data-testid="box" {...f.getKeyboardProps()} {...f.getDragProps()}>
        <input data-testid="field" />
        <span data-testid="handle" {...f.getHandleProps('e')} />
        <span data-testid="rotate" {...f.getRotateProps()} />
        {children}
      </div>
    </Surface>
  );
}

const nextFrame = () =>
  act(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));

const phasesOf = (onTransaction: { mock: { calls: unknown[][] } }) =>
  onTransaction.mock.calls.map(([transaction]) => (transaction as Transaction).phase);

const pointer = (clientX: number, clientY: number, extra: object = {}) => ({
  pointerId: 1,
  button: 0,
  clientX,
  clientY,
  ...extra,
});

describe('useFrame', () => {
  beforeAll(() => {
    HTMLElement.prototype.setPointerCapture = vi.fn();
    HTMLElement.prototype.releasePointerCapture = vi.fn();
  });

  it('does not snap keyboard nudges back to the grid', () => {
    let frame = start;
    render(<Harness snap={snapToGrid(24)} expose={next => (frame = next)} />);
    fireEvent.keyDown(screen.getByTestId('box'), { key: 'ArrowRight' });
    expect(frame.x).toBe(11);
  });

  it('ignores key events from nested inputs', () => {
    let frame = start;
    render(<Harness expose={next => (frame = next)} />);
    fireEvent.keyDown(screen.getByTestId('field'), { key: 'ArrowRight' });
    expect(frame.x).toBe(10);
  });

  it('discards a snap that would break the minimum size', () => {
    const others: Frame[] = [{ x: 107, y: 0, width: 20, height: 10, rotation: 0 }];
    let frame = start;
    render(
      <Harness
        snap={snapToFrames(others)}
        constraints={{ minWidth: 100 }}
        expose={next => (frame = next)}
      />
    );
    const handle = screen.getByTestId('handle');
    fireEvent.pointerDown(handle, pointer(110, 20));
    fireEvent.pointerUp(handle, pointer(102, 20));
    expect(frame.width).toBe(100);
  });

  it('would have snapped that same resize without the minimum size', () => {
    const others: Frame[] = [{ x: 107, y: 0, width: 20, height: 10, rotation: 0 }];
    let frame = start;
    render(<Harness snap={snapToFrames(others)} expose={next => (frame = next)} />);
    const handle = screen.getByTestId('handle');
    fireEvent.pointerDown(handle, pointer(110, 20));
    fireEvent.pointerUp(handle, pointer(106, 20));
    expect(frame.x + frame.width).toBe(107);
  });

  it('snaps a resize when the result stays valid', () => {
    const others: Frame[] = [{ x: 200, y: 0, width: 50, height: 10, rotation: 0 }];
    let frame = start;
    render(<Harness snap={snapToFrames(others)} expose={next => (frame = next)} />);
    const handle = screen.getByTestId('handle');
    fireEvent.pointerDown(handle, pointer(110, 20));
    fireEvent.pointerUp(handle, pointer(198, 20));
    expect(frame.x + frame.width).toBe(200);
  });

  describe('before the pointer moves', () => {
    const turned: Frame = { ...start, rotation: 10 };
    const cases = [
      { testId: 'box', kind: 'move' },
      { testId: 'handle', kind: 'resize' },
      { testId: 'rotate', kind: 'rotate' },
    ];

    it.each(cases)('keeps the initial frame on a $kind click', ({ testId }) => {
      const onFrame = vi.fn();
      render(
        <Harness
          initial={turned}
          snap={snapToGrid(24)}
          constraints={{ rotationStep: 45 }}
          onFrame={onFrame}
        />
      );
      const target = screen.getByTestId(testId);
      fireEvent.pointerDown(target, pointer(60, 5));
      fireEvent.pointerUp(target, pointer(60, 5));
      expect(onFrame).not.toHaveBeenCalled();
    });

    it.each(cases)('ignores a $kind event without displacement', async ({ testId }) => {
      const onFrame = vi.fn();
      render(
        <Harness
          initial={turned}
          snap={snapToGrid(24)}
          constraints={{ rotationStep: 45 }}
          onFrame={onFrame}
        />
      );
      const target = screen.getByTestId(testId);
      fireEvent.pointerDown(target, pointer(60, 5));
      fireEvent.pointerMove(target, pointer(60, 5));
      await nextFrame();
      expect(onFrame).not.toHaveBeenCalled();
      fireEvent.pointerUp(target, pointer(60, 5));
      expect(onFrame).not.toHaveBeenCalled();
    });

    it('computes normally once the pointer moved and came back', () => {
      let frame = start;
      render(<Harness snap={snapToGrid(24)} expose={next => (frame = next)} />);
      const box = screen.getByTestId('box');
      fireEvent.pointerDown(box, pointer(60, 5));
      fireEvent.pointerMove(box, pointer(100, 5));
      fireEvent.pointerUp(box, pointer(60, 5));
      expect(frame).toMatchObject({ x: 0, y: 0 });
    });
  });

  describe('drag threshold', () => {
    const cases = [
      { testId: 'box', kind: 'move' },
      { testId: 'handle', kind: 'resize' },
      { testId: 'rotate', kind: 'rotate' },
    ];

    const press = (testId: string, options: Partial<UseFrameOptions> = {}) => {
      const state = { frame: start };
      const onFrame = vi.fn();
      const onTransaction = vi.fn();
      render(
        <Harness
          {...options}
          expose={next => (state.frame = next)}
          onFrame={onFrame}
          onTransaction={onTransaction}
        />
      );
      const target = screen.getByTestId(testId);
      fireEvent.pointerDown(target, pointer(60, 5));
      return {
        state,
        onFrame,
        onTransaction,
        moveTo: (x: number, y: number) => {
          fireEvent.pointerMove(target, pointer(x, y));
          return nextFrame();
        },
        releaseAt: (x: number, y: number) => fireEvent.pointerUp(target, pointer(x, y)),
      };
    };

    it.each(cases)('treats a $kind of less than 3 pixels as a click', async ({ testId }) => {
      const { onFrame, onTransaction, moveTo, releaseAt } = press(testId);
      await moveTo(62, 7);
      fireEvent.keyDown(window, { key: 'Shift', shiftKey: true });
      await nextFrame();
      expect(onFrame).not.toHaveBeenCalled();
      expect(phasesOf(onTransaction)).toEqual([]);
      releaseAt(62, 7);
      expect(onFrame).not.toHaveBeenCalled();
      expect(onTransaction).not.toHaveBeenCalled();
    });

    it('measures from the press point once it is crossed', async () => {
      const { state, moveTo } = press('box');
      await moveTo(62, 5);
      expect(state.frame.x).toBe(10);
      await moveTo(63, 5);
      expect(state.frame.x).toBe(13);
    });

    it('stays crossed when the pointer returns', async () => {
      const { state, moveTo, releaseAt } = press('box');
      await moveTo(80, 5);
      await moveTo(61, 5);
      expect(state.frame.x).toBe(11);
      releaseAt(61, 5);
      expect(state.frame.x).toBe(11);
    });

    it('can be crossed by the release itself', () => {
      const { state, releaseAt } = press('box');
      releaseAt(63, 5);
      expect(state.frame.x).toBe(13);
    });

    it('is configurable', async () => {
      const { state, moveTo } = press('box', { dragThreshold: 10 });
      await moveTo(69, 5);
      expect(state.frame.x).toBe(10);
      await moveTo(70, 5);
      expect(state.frame.x).toBe(20);
    });

    it('reacts to the first pixel when it is 0', async () => {
      const { state, onFrame, moveTo } = press('box', { dragThreshold: 0 });
      await moveTo(60, 5);
      expect(onFrame).not.toHaveBeenCalled();
      await moveTo(61, 5);
      expect(state.frame.x).toBe(11);
    });
  });

  describe('interactive elements', () => {
    const outerElements: [string, () => HTMLElement][] = [
      [
        'contenteditable',
        () => {
          const outer = document.createElement('div');
          outer.setAttribute('contenteditable', 'true');
          return outer;
        },
      ],
      ['link', () => document.createElement('a')],
      ['button', () => document.createElement('button')],
    ];

    it.each(outerElements)('drags from a child inside an outer %s', (_name, createOuter) => {
      const container = document.body.appendChild(createOuter());
      let frame = start;
      render(
        <Harness expose={next => (frame = next)}>
          <p data-testid="child" />
        </Harness>,
        { container }
      );
      const child = screen.getByTestId('child');
      fireEvent.pointerDown(child, pointer(0, 0));
      fireEvent.pointerUp(child, pointer(30, 0));
      expect(frame.x).toBe(40);
    });

    it('does not drag from a child of a contenteditable frame', () => {
      const onTransaction = vi.fn();
      render(
        <Harness onTransaction={onTransaction}>
          <p data-testid="child" />
        </Harness>
      );
      screen.getByTestId('box').setAttribute('contenteditable', 'true');
      fireEvent.pointerDown(screen.getByTestId('child'), pointer(0, 0));
      expect(onTransaction).not.toHaveBeenCalled();
    });

    it('drags from a child with contenteditable set to false', () => {
      const onTransaction = vi.fn();
      render(
        <Harness onTransaction={onTransaction}>
          <p data-testid="child" contentEditable={false} />
        </Harness>
      );
      fireEvent.pointerDown(screen.getByTestId('child'), pointer(0, 0));
      fireEvent.pointerMove(screen.getByTestId('child'), pointer(9, 0));
      expect(phasesOf(onTransaction)).toEqual(['start']);
    });

    it('does not drag from a button rendered through a portal', () => {
      const onTransaction = vi.fn();
      render(
        <Harness onTransaction={onTransaction}>
          {createPortal(<button data-testid="portaled" />, document.body)}
        </Harness>
      );
      fireEvent.pointerDown(screen.getByTestId('portaled'), pointer(0, 0));
      expect(onTransaction).not.toHaveBeenCalled();
    });
  });

  describe('interrupted drags', () => {
    it('cancels and restores the initial frame when it unmounts', async () => {
      const onFrame = vi.fn();
      const onTransaction = vi.fn();
      const { unmount } = render(<Harness onFrame={onFrame} onTransaction={onTransaction} />);
      const box = screen.getByTestId('box');
      fireEvent.pointerDown(box, pointer(0, 0));
      fireEvent.pointerMove(box, pointer(30, 0));
      await nextFrame();
      unmount();
      expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'cancel']);
      expect(onFrame.mock.calls.map(([frame]) => frame.x)).toEqual([40, 10]);
      await nextFrame();
      expect(onFrame).toHaveBeenCalledTimes(2);
    });

    it('emits nothing on mount or on an idle unmount under StrictMode', () => {
      const onFrame = vi.fn();
      const onTransaction = vi.fn();
      const { unmount } = render(<Harness onFrame={onFrame} onTransaction={onTransaction} />, {
        wrapper: StrictMode,
      });
      unmount();
      expect(onFrame).not.toHaveBeenCalled();
      expect(onTransaction).not.toHaveBeenCalled();
    });

    it('drags and cancels once under StrictMode', () => {
      const onTransaction = vi.fn();
      const { unmount } = render(<Harness onTransaction={onTransaction} />, {
        wrapper: StrictMode,
      });
      fireEvent.pointerDown(screen.getByTestId('box'), pointer(0, 0));
      fireEvent.pointerMove(screen.getByTestId('box'), pointer(9, 0));
      expect(phasesOf(onTransaction)).toEqual(['start']);
      unmount();
      expect(phasesOf(onTransaction)).toEqual(['start', 'cancel']);
    });

    it('cancels when it becomes disabled', async () => {
      let frame = start;
      const onTransaction = vi.fn();
      const props = { onTransaction, expose: (next: Frame) => (frame = next) };
      const { rerender } = render(<Harness {...props} />);
      const box = screen.getByTestId('box');
      fireEvent.pointerDown(box, pointer(0, 0));
      fireEvent.pointerMove(box, pointer(30, 0));
      await nextFrame();
      expect(frame.x).toBe(40);
      rerender(<Harness {...props} disabled />);
      expect(frame).toEqual(start);
      fireEvent.pointerMove(box, pointer(60, 0));
      fireEvent.pointerUp(box, pointer(60, 0));
      await nextFrame();
      expect(frame).toEqual(start);
      expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'cancel']);
    });

    it('stays cancelled when the app cancels from onChange', async () => {
      const onTransaction = vi.fn();
      const results: UseFrameResult[] = [];
      const onFrame = vi.fn().mockImplementationOnce(() => results.at(-1)?.cancel());
      render(
        <Harness
          onFrame={onFrame}
          onTransaction={onTransaction}
          exposeResult={result => results.push(result)}
        />
      );
      const box = screen.getByTestId('box');
      fireEvent.pointerDown(box, pointer(0, 0));
      fireEvent.pointerMove(box, pointer(30, 0));
      await nextFrame();
      expect(phasesOf(onTransaction)).toEqual(['start', 'cancel']);
      expect(results.at(-1)).toMatchObject({ isActive: false, frame: start });
    });

    it('keeps the drag alive when disabled goes from undefined to false', () => {
      const onTransaction = vi.fn();
      const { rerender } = render(<Harness onTransaction={onTransaction} />);
      fireEvent.pointerDown(screen.getByTestId('box'), pointer(0, 0));
      fireEvent.pointerMove(screen.getByTestId('box'), pointer(9, 0));
      rerender(<Harness onTransaction={onTransaction} disabled={false} />);
      expect(phasesOf(onTransaction)).toEqual(['start']);
    });
  });

  describe('keyboard rotation', () => {
    const press = (key: string, extra: object = {}) =>
      fireEvent.keyDown(screen.getByTestId('box'), { key, ctrlKey: true, ...extra });

    const renderRotated = (rotation: number, rotationStep?: number) => {
      const state = { rotation };
      render(
        <Harness
          initial={{ ...start, rotation }}
          expose={next => (state.rotation = next.rotation)}
          {...(rotationStep === undefined ? {} : { constraints: { rotationStep } })}
        />
      );
      return state;
    };

    it('goes to the next multiple of the rotation step', () => {
      const state = renderRotated(30, 45);
      press(']');
      expect(state.rotation).toBe(45);
      press(']');
      expect(state.rotation).toBe(90);
    });

    it('goes to the previous multiple of the rotation step', () => {
      const state = renderRotated(30, 45);
      press('[');
      expect(state.rotation).toBe(0);
      press('[');
      expect(state.rotation).toBe(-45);
    });

    it.each([45 - 1e-10, 45 + 1e-10])('treats %d as already on a multiple', rotation => {
      const state = renderRotated(rotation, 45);
      press(']');
      expect(state.rotation).toBe(90);
      press(']');
      press('[');
      expect(state.rotation).toBe(90);
    });

    it.each([45 - 1e-10, 45 + 1e-10])('steps back a full multiple from %d', rotation => {
      const state = renderRotated(rotation, 45);
      press('[');
      expect(state.rotation).toBe(0);
    });

    it.each([
      ['}', 15],
      ['{', -15],
    ])('accepts the shifted key %s', (key, rotation) => {
      const state = renderRotated(0);
      press(key, { shiftKey: true });
      expect(state.rotation).toBe(rotation);
    });

    it('keeps rotating by 15 with Shift', () => {
      const state = renderRotated(30, 45);
      press(']', { shiftKey: true });
      expect(state.rotation).toBe(45);
      press(']', { shiftKey: true });
      expect(state.rotation).toBe(60);
    });

    it.each([undefined, 0])('rotates by 1 when the rotation step is %s', step => {
      const state = renderRotated(30, step);
      press(']');
      expect(state.rotation).toBe(31);
    });
  });

  describe('modifier keys during a drag', () => {
    const drag = async (options: Partial<UseFrameOptions> = {}) => {
      const state = { frame: start };
      const onTransaction = vi.fn();
      render(
        <Harness {...options} onTransaction={onTransaction} expose={next => (state.frame = next)} />
      );
      const box = screen.getByTestId('box');
      fireEvent.pointerDown(box, pointer(0, 0));
      fireEvent.pointerMove(box, pointer(30, 20));
      await nextFrame();
      expect(state.frame).toMatchObject({ x: 40, y: 30 });
      return { state, box, onTransaction };
    };

    it('applies Shift on the next frame and undoes it on release', async () => {
      const { state, onTransaction } = await drag();
      fireEvent.keyDown(window, { key: 'Shift', shiftKey: true });
      await nextFrame();
      expect(state.frame).toMatchObject({ x: 40, y: 10 });
      expect(onTransaction.mock.lastCall?.[0].modifiers.shift).toBe(true);
      fireEvent.keyUp(window, { key: 'Shift', shiftKey: false });
      await nextFrame();
      expect(state.frame).toMatchObject({ x: 40, y: 30 });
    });

    it('applies Alt to a live resize', async () => {
      let frame = start;
      render(<Harness expose={next => (frame = next)} />);
      const handle = screen.getByTestId('handle');
      fireEvent.pointerDown(handle, pointer(110, 20));
      fireEvent.pointerMove(handle, pointer(120, 20));
      fireEvent.keyDown(window, { key: 'Alt', altKey: true });
      await nextFrame();
      expect(frame).toMatchObject({ x: 0, width: 120 });
    });

    it('does not update again while a held key repeats', async () => {
      const { onTransaction } = await drag();
      fireEvent.keyDown(window, { key: 'Shift', shiftKey: true });
      await nextFrame();
      fireEvent.keyDown(window, { key: 'Shift', shiftKey: true, repeat: true });
      await nextFrame();
      expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'update']);
    });

    it('waits for the pointer to move', async () => {
      const onFrame = vi.fn();
      render(<Harness onFrame={onFrame} />);
      const box = screen.getByTestId('box');
      fireEvent.pointerDown(box, pointer(0, 0));
      fireEvent.keyDown(window, { key: 'Shift', shiftKey: true });
      await nextFrame();
      expect(onFrame).not.toHaveBeenCalled();
      fireEvent.pointerMove(box, pointer(30, 20, { shiftKey: true }));
      await nextFrame();
      expect(onFrame.mock.lastCall?.[0]).toMatchObject({ x: 40, y: 10 });
    });

    it('ignores them when modifiers are turned off', async () => {
      const { state, onTransaction } = await drag({ modifiers: false });
      fireEvent.keyDown(window, { key: 'Shift', shiftKey: true });
      await nextFrame();
      expect(state.frame).toMatchObject({ x: 40, y: 30 });
      expect(phasesOf(onTransaction)).toEqual(['start', 'update']);
    });

    it('does not cancel when Escape is released', async () => {
      const { onTransaction } = await drag();
      fireEvent.keyUp(window, { key: 'Escape' });
      expect(phasesOf(onTransaction)).toEqual(['start', 'update']);
    });

    it('removes its key listeners when the drag ends', async () => {
      const added = vi.spyOn(window, 'addEventListener');
      const removed = vi.spyOn(window, 'removeEventListener');
      const keyListeners = (spy: { mock: { calls: unknown[][] } }) =>
        spy.mock.calls
          .filter(([type]) => type === 'keydown' || type === 'keyup')
          .map(([type, listener]) => [type, listener]);
      const { box } = await drag();
      fireEvent.pointerUp(box, pointer(30, 20));
      expect(keyListeners(added).map(([type]) => type)).toEqual(['keydown', 'keyup']);
      expect(keyListeners(removed)).toEqual(keyListeners(added));
      added.mockRestore();
      removed.mockRestore();
    });
  });

  describe('resizing against bounds', () => {
    const bounds: Frame = { x: 0, y: 0, width: 110, height: 500, rotation: 0 };

    it('stops a keyboard resize at the bounds without moving the frame', () => {
      let frame = start;
      render(<Harness constraints={{ bounds }} expose={next => (frame = next)} />);
      fireEvent.keyDown(screen.getByTestId('box'), { key: 'ArrowRight', altKey: true });
      expect(frame).toMatchObject({ x: 10, width: 100 });
    });

    it('stops a pointer resize at the bounds without moving the frame', () => {
      let frame = start;
      render(
        <Harness
          constraints={{ bounds: { ...bounds, width: 130 } }}
          expose={next => (frame = next)}
        />
      );
      const handle = screen.getByTestId('handle');
      fireEvent.pointerDown(handle, pointer(110, 20));
      fireEvent.pointerUp(handle, pointer(180, 20));
      expect(frame).toMatchObject({ x: 10, width: 120 });
    });

    it('still pushes a moved frame back inside the bounds', () => {
      let frame = start;
      render(<Harness constraints={{ bounds }} expose={next => (frame = next)} />);
      const box = screen.getByTestId('box');
      fireEvent.pointerDown(box, pointer(0, 0));
      fireEvent.pointerUp(box, pointer(-50, 0));
      expect(frame).toMatchObject({ x: 0, width: 100 });
      fireEvent.keyDown(box, { key: 'ArrowLeft' });
      expect(frame).toMatchObject({ x: 0, width: 100 });
    });
  });

  describe('rotating against bounds', () => {
    const bounds: Frame = { x: 0, y: 0, width: 130, height: 60, rotation: 0 };
    const renderBounded = (constraints: UseFrameOptions['constraints'] = { bounds }) => {
      const state = { frame: start };
      render(
        <Harness
          initial={{ ...start, y: 5 }}
          constraints={{ bounds, ...constraints }}
          expose={next => (state.frame = next)}
        />
      );
      return state;
    };
    const expectAgainstBounds = (frame: Frame) => {
      const box = aabb(frame);
      expect(frame.rotation).toBeGreaterThan(0);
      expect(frame.rotation).toBeLessThan(15);
      expect(box.height).toBeCloseTo(60, 6);
      expect(box.y).toBeCloseTo(0, 6);
    };

    it('stops a pointer rotation at the closest angle that fits', () => {
      const state = renderBounded();
      const target = screen.getByTestId('rotate');
      fireEvent.pointerDown(target, pointer(60, 0));
      fireEvent.pointerUp(target, pointer(75, 0));
      expectAgainstBounds(state.frame);
    });

    it('stops a keyboard rotation at the closest angle that fits', () => {
      const state = renderBounded();
      fireEvent.keyDown(screen.getByTestId('box'), { key: '}', ctrlKey: true, shiftKey: true });
      expectAgainstBounds(state.frame);
    });

    it('stays on multiples of the rotation step from the keyboard', () => {
      const state = renderBounded({ rotationStep: 15 });
      fireEvent.keyDown(screen.getByTestId('box'), { key: ']', ctrlKey: true });
      expect(state.frame.rotation).toBe(0);
    });
  });

  describe('snapping against bounds', () => {
    const drag = async (
      testId: string,
      from: [number, number],
      to: [number, number],
      options: Partial<UseFrameOptions> & { initial?: Frame }
    ) => {
      const state = { frame: start, guides: [] as Guide[] };
      render(
        <Harness
          {...options}
          exposeResult={({ frame, guides }) => Object.assign(state, { frame, guides })}
        />
      );
      const target = screen.getByTestId(testId);
      fireEvent.pointerDown(target, pointer(...from));
      fireEvent.pointerMove(target, pointer(...to));
      await nextFrame();
      return state;
    };
    const axesOf = (guides: Guide[]) => guides.map(({ axis }) => axis);

    it('keeps the snap on the other axis when one axis leaves the bounds', async () => {
      const { frame, guides } = await drag('box', [0, 0], [-10, 88], {
        constraints: { bounds: { x: 0, y: 0, width: 500, height: 500, rotation: 0 } },
        snap: snapToFrames([{ x: -2, y: 100, width: 20, height: 10, rotation: 0 }]),
      });
      expect(frame).toMatchObject({ x: 0, y: 100 });
      expect(axesOf(guides)).toEqual(['y']);
    });

    it.each(['align', 'gap'] as const)('drops only the rejected %s guides', async kind => {
      const snap: Snapper = candidate => ({
        frame: { ...candidate, x: candidate.x + 2, y: candidate.y + 3 },
        guides: [
          { axis: 'x', position: 1, kind },
          { axis: 'y', position: 2, kind },
          { axis: 'x', position: 3, kind },
        ],
      });
      const { frame, guides } = await drag('box', [0, 0], [0, 50], {
        constraints: { bounds: { x: 0, y: 0, width: 500, height: 110, rotation: 0 } },
        snap,
      });
      expect(frame).toMatchObject({ x: 12, y: 60 });
      expect(guides.map(({ position }) => position)).toEqual([1, 3]);
    });

    it('drops the whole snap when both axes leave the bounds', async () => {
      const { frame, guides } = await drag('box', [0, 0], [-10, -10], {
        constraints: { bounds: { x: 0, y: 0, width: 500, height: 500, rotation: 0 } },
        snap: snapToFrames([{ x: -2, y: -3, width: 20, height: 200, rotation: 0 }]),
      });
      expect(frame).toMatchObject({ x: 0, y: 0 });
      expect(guides).toEqual([]);
    });

    it('snaps a moved frame that is taller than its bounds', async () => {
      const { frame, guides } = await drag('box', [0, 0], [88, 0], {
        constraints: { bounds: { x: 0, y: 0, width: 500, height: 40, rotation: 0 } },
        snap: snapToFrames([{ x: 100, y: 200, width: 20, height: 10, rotation: 0 }]),
      });
      expect(frame).toMatchObject({ x: 100, y: 0 });
      expect(axesOf(guides)).toEqual(['x']);
    });

    it('snaps a resize of a frame that already sticks out', async () => {
      const { frame } = await drag('handle', [110, 20], [198, 20], {
        constraints: { bounds: { x: 0, y: 20, width: 500, height: 500, rotation: 0 } },
        snap: snapToFrames([{ x: 200, y: 200, width: 50, height: 10, rotation: 0 }]),
      });
      expect(frame).toEqual({ ...start, width: 190 });
    });

    it('rejects a resize snap that sticks out further', async () => {
      const { frame, guides } = await drag('handle', [110, 20], [180, 20], {
        constraints: { bounds: { x: 0, y: 0, width: 105, height: 500, rotation: 0 } },
        snap: snapToFrames([{ x: 113, y: 200, width: 50, height: 10, rotation: 0 }]),
      });
      expect(frame).toEqual(start);
      expect(guides).toEqual([]);
    });

    it('rejects a rotation snap that leaves the bounds', async () => {
      const { frame } = await drag('rotate', [60, 0], [62, 60], {
        dragThreshold: 0,
        constraints: { bounds: { x: 0, y: 0, width: 130, height: 70, rotation: 0 } },
        snap: candidate => ({ frame: { ...candidate, rotation: 90 }, guides: [] }),
      });
      expect(frame.rotation).not.toBe(90);
    });

    it('snaps a moved frame that is smaller than the minimum size', async () => {
      const { frame } = await drag('box', [0, 0], [88, 0], {
        constraints: { minWidth: 200 },
        snap: snapToFrames([{ x: 100, y: 200, width: 20, height: 10, rotation: 0 }]),
      });
      expect(frame.x).toBe(100);
    });
  });

  describe('ratio in the snap context', () => {
    const contextFor = (testId: string, options: Partial<UseFrameOptions>, extra: object = {}) => {
      const contexts: SnapContext[] = [];
      render(
        <Harness
          {...options}
          snap={(_candidate, context) => {
            contexts.push(context);
            return null;
          }}
        />
      );
      const target = screen.getByTestId(testId);
      fireEvent.pointerDown(target, pointer(110, 20, extra));
      fireEvent.pointerUp(target, pointer(150, 20, extra));
      return contexts.at(-1);
    };

    it.each<[string, Partial<UseFrameOptions>, object, number]>([
      ['the ratio is preserved', { constraints: { aspectRatio: 'preserve' } }, {}, 2],
      ['the ratio is a number', { constraints: { aspectRatio: 1.5 } }, {}, 1.5],
      ['Shift is held', {}, { shiftKey: true }, 2],
    ])('is present when %s', (_name, options, extra, ratio) => {
      expect(contextFor('handle', options, extra)?.aspectRatio).toBe(ratio);
    });

    it.each<[string, string, Partial<UseFrameOptions>, object]>([
      ['a free resize', 'handle', {}, {}],
      ['Shift with modifiers off', 'handle', { modifiers: false }, { shiftKey: true }],
      ['a move', 'box', { constraints: { aspectRatio: 'preserve' } }, {}],
    ])('is absent for %s', (_name, testId, options, extra) => {
      expect(contextFor(testId, options, extra)).not.toHaveProperty('aspectRatio');
    });
  });

  it('snaps a frame without width even when the ratio is preserved', () => {
    const others: Frame[] = [{ x: 200, y: 0, width: 50, height: 10, rotation: 0 }];
    let frame = start;
    render(
      <Harness
        initial={{ ...start, width: 0 }}
        snap={snapToFrames(others)}
        constraints={{ aspectRatio: 'preserve' }}
        expose={next => (frame = next)}
      />
    );
    const handle = screen.getByTestId('handle');
    fireEvent.pointerDown(handle, pointer(10, 20));
    fireEvent.pointerUp(handle, pointer(198, 20));
    expect(frame.x + frame.width).toBe(200);
  });

  describe('operations', () => {
    const renderResults = (constraints?: () => UseFrameOptions['constraints']) => {
      const results: UseFrameResult[] = [];
      const element = () => {
        const current = constraints?.();
        return (
          <Harness
            exposeResult={result => results.push(result)}
            {...(current ? { constraints: current } : {})}
          />
        );
      };
      const { rerender } = render(element());
      rerender(element());
      return results;
    };

    it('lists every operation by default', () => {
      expect(renderResults()[0]?.operations).toEqual(['move', 'resize', 'rotate', 'skew']);
    });

    it('is empty when nothing is allowed', () => {
      expect(renderResults(() => ({ operations: [] }))[0]?.operations).toEqual([]);
    });

    it('keeps the result identity with inline constraints', () => {
      const results = renderResults(() => ({ operations: ['move'] }));
      expect(results.length).toBeGreaterThan(1);
      expect(results[0]?.operations).toEqual(['move']);
      expect(new Set(results).size).toBe(1);
    });
  });
});

describe('useFrame beyond dragging', () => {
  it('transforms with a stable function and one programmatic transaction', () => {
    const onTransaction = vi.fn<(transaction: Transaction) => void>();
    const state = {} as { frame: Frame; result: UseFrameResult };
    render(
      <StrictMode>
        <Harness
          onTransaction={onTransaction}
          expose={frame => {
            state.frame = frame;
          }}
          exposeResult={result => {
            state.result = result;
          }}
        />
      </StrictMode>
    );
    const { transform } = state.result;
    act(() => transform({ x: 40, rotation: 15 }));
    expect(state.frame).toEqual({ ...start, x: 40, rotation: 15 });
    expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'end']);
    expect(onTransaction.mock.lastCall?.[0].source).toBe('programmatic');
    expect(state.result.transform).toBe(transform);
  });

  it('takes keyboard steps and reports a duplicate', () => {
    const onDuplicate = vi.fn<(transaction: Transaction) => void>();
    let frame = start;
    render(
      <Harness
        keyboardSteps={{ distance: 5 }}
        onDuplicate={onDuplicate}
        expose={next => {
          frame = next;
        }}
      />
    );
    const box = screen.getByTestId('box');
    fireEvent.keyDown(box, { key: 'ArrowRight' });
    expect(frame.x).toBe(15);
    const press = { pointerId: 1, button: 0, altKey: true, clientX: 0, clientY: 0 };
    fireEvent.pointerDown(box, press);
    fireEvent.pointerUp(box, { ...press, clientX: 30 });
    expect(frame.x).toBe(45);
    expect(onDuplicate).toHaveBeenCalledOnce();
    expect(onDuplicate.mock.lastCall?.[0].initial.x).toBe(15);
  });
});
