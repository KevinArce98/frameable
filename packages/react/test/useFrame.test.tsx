import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Surface, snapToFrames, snapToGrid, useFrame } from '../src';
import type { Frame, Transaction, UseFrameOptions, UseFrameResult } from '../src';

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
      expect(onFrame.mock.calls).toEqual([[turned]]);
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
      expect(onFrame.mock.calls).toEqual([[turned]]);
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

    it('keeps the drag alive when disabled goes from undefined to false', () => {
      const onTransaction = vi.fn();
      const { rerender } = render(<Harness onTransaction={onTransaction} />);
      fireEvent.pointerDown(screen.getByTestId('box'), pointer(0, 0));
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
      expect(renderResults()[0]?.operations).toEqual(['move', 'resize', 'rotate']);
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
