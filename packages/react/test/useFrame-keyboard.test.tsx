import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useFrame } from '../src';
import type { Frame, Transaction, UseFrameOptions, UseFrameResult } from '../src';
import { pointer, start } from './helpers';

type HarnessOptions = Omit<UseFrameOptions, 'frame' | 'onChange' | 'onTransaction'> & {
  initial?: Frame;
  adjust?: (frame: Frame) => Frame;
};

function setup(options: HarnessOptions = {}) {
  const state = {} as { result: UseFrameResult };
  const onFrame = vi.fn<(frame: Frame) => void>();
  const onTransaction = vi.fn<(transaction: Transaction) => void>();

  function Harness({ initial = start, adjust = next => next, ...rest }: HarnessOptions) {
    const [frame, setFrame] = useState(initial);
    const result = useFrame({
      ...rest,
      frame,
      onTransaction,
      onChange: next => {
        onFrame(next);
        setFrame(adjust(next));
      },
    });
    state.result = result;
    return (
      <div data-testid="box" {...result.getKeyboardProps()} {...result.getDragProps()}>
        <input data-testid="field" />
      </div>
    );
  }

  const view = render(<Harness {...options} />);
  const box = screen.getByTestId('box');
  return {
    state,
    box,
    onFrame,
    onTransaction,
    unmount: view.unmount,
    update: (next: HarnessOptions) => view.rerender(<Harness {...options} {...next} />),
    press: (key: string, extra: object = {}) => fireEvent.keyDown(box, { key, ...extra }),
    transactions: () => onTransaction.mock.calls.map(([transaction]) => transaction),
    phases: () => onTransaction.mock.calls.map(([transaction]) => transaction.phase),
  };
}

describe('keyboard with modifiers turned off', () => {
  it('moves by 1 with Shift and still reports the real keys', () => {
    const { state, press, transactions } = setup({ modifiers: false });
    press('ArrowRight', { shiftKey: true });
    expect(state.result.frame.x).toBe(11);
    expect(transactions().map(({ modifiers }) => modifiers.shift)).toEqual([true, true]);
  });

  it('still resizes with Alt, by 1 with Shift', () => {
    const { state, press } = setup({ modifiers: false });
    press('ArrowRight', { altKey: true, shiftKey: true });
    expect(state.result.frame).toEqual({ ...start, width: 101 });
  });

  it.each([
    [undefined, 1],
    [45, 45],
  ])('ignores the 15 degree step with a rotation step of %s', (rotationStep, rotation) => {
    const { state, press } = setup({
      modifiers: false,
      ...(rotationStep === undefined ? {} : { constraints: { rotationStep } }),
    });
    press('}', { ctrlKey: true, shiftKey: true });
    expect(state.result.frame.rotation).toBe(rotation);
  });

  it('also applies inside the keyboard mode', () => {
    const { state, press } = setup({ modifiers: false });
    press('Enter');
    press('ArrowDown', { shiftKey: true });
    expect(state.result.frame.y).toBe(11);
  });
});

describe('keyboard mode', () => {
  it('starts with Enter without changing the frame', () => {
    const { state, press, onFrame, transactions } = setup();
    expect(press('Enter')).toBe(false);
    expect(transactions()).toMatchObject([
      { phase: 'start', kind: 'move', source: 'keyboard', initial: start, frame: start, delta: {} },
    ]);
    expect(state.result.isActive).toBe(true);
    expect(state.result.transaction).toBe(transactions()[0]);
    expect(onFrame).not.toHaveBeenCalled();
  });

  it('keeps one transaction across moves, resizes and rotations', () => {
    const { state, press, transactions } = setup();
    press('Enter');
    press('ArrowRight', { shiftKey: true });
    expect(state.result.transaction).toMatchObject({ phase: 'update', kind: 'move' });
    press('ArrowDown', { altKey: true });
    press(']', { ctrlKey: true });
    press('Enter');
    const all = transactions();
    expect(all.map(({ phase, kind }) => [phase, kind])).toEqual([
      ['start', 'move'],
      ['update', 'move'],
      ['update', 'resize'],
      ['update', 'rotate'],
      ['end', 'resize'],
    ]);
    expect(new Set(all.map(({ id }) => id)).size).toBe(1);
    expect(all.every(({ initial }) => initial === start)).toBe(true);
    expect(all.map(({ delta }) => delta)).toEqual([
      {},
      { x: 10 },
      { x: 10, height: 1 },
      { x: 10, height: 1, rotation: 1 },
      { x: 10, height: 1, rotation: 1 },
    ]);
    expect(all.at(-1)?.frame).toEqual({ x: 20, y: 10, width: 100, height: 51, rotation: 1 });
    expect(state.result.frame).toEqual(all.at(-1)?.frame);
    expect(state.result.isActive).toBe(false);
    expect(state.result.transaction).toBeNull();
  });

  it('reports the last frame once and the keys held when it ends', () => {
    const { press, onFrame, transactions } = setup();
    press('Enter');
    press('ArrowRight', { shiftKey: true });
    expect(press('Enter')).toBe(false);
    expect(onFrame.mock.calls.map(([frame]) => frame.x)).toEqual([20]);
    expect(transactions().at(-1)?.modifiers.shift).toBe(false);
  });

  it('goes back to one transaction per key once it ends', () => {
    const { press, phases } = setup();
    press('Enter');
    press('Enter');
    press('ArrowRight');
    fireEvent.keyUp(window, { key: 'ArrowRight' });
    expect(phases()).toEqual(['start', 'end', 'start', 'update', 'end']);
  });

  it('accumulates keys that arrive before React renders', () => {
    const { state, press, transactions } = setup();
    act(() => {
      press('Enter');
      press('ArrowRight');
      press('ArrowRight');
      press('ArrowRight');
      expect(state.result.frame.x).toBe(10);
      press('Enter');
    });
    expect(state.result.frame.x).toBe(13);
    expect(transactions().map(({ frame }) => frame.x)).toEqual([10, 11, 12, 13, 13]);
  });

  it('continues from the frame the app decided to keep', () => {
    const { state, press } = setup({
      initial: { ...start, x: 1 },
      adjust: next => ({ ...next, x: Math.max(0, next.x) }),
    });
    press('Enter');
    for (let count = 0; count < 5; count += 1) press('ArrowLeft');
    expect(state.result.frame.x).toBe(0);
    press('ArrowRight');
    expect(state.result.frame.x).toBe(1);
  });

  it('cancels with Escape and restores the frame at Enter', () => {
    const { state, press, onFrame, transactions, phases } = setup();
    press('ArrowRight');
    press('Enter');
    press('ArrowRight');
    press('ArrowRight');
    expect(press('Escape')).toBe(false);
    expect(phases().slice(3)).toEqual(['start', 'update', 'update', 'cancel']);
    expect(transactions().at(-1)).toMatchObject({ source: 'keyboard', delta: {} });
    expect(onFrame.mock.lastCall?.[0].x).toBe(11);
    expect(state.result.frame.x).toBe(11);
    expect(state.result.isActive).toBe(false);
  });

  it('cancels with an Escape that arrives before React renders', () => {
    const { press, phases } = setup();
    act(() => {
      press('Enter');
      press('Escape');
    });
    expect(phases()).toEqual(['start', 'cancel']);
  });

  it('leaves Escape alone when it is not live', () => {
    const { press, phases } = setup();
    expect(press('Escape')).toBe(true);
    expect(phases()).toEqual([]);
  });

  it('ends when the frame loses focus', () => {
    const { state, box, press, phases } = setup();
    act(() => box.focus());
    press('Enter');
    press('ArrowRight');
    expect(state.result.isActive).toBe(true);
    act(() => screen.getByTestId('field').focus());
    expect(phases()).toEqual(['start', 'update', 'end']);
    expect(state.result.frame.x).toBe(11);
  });

  it('ignores Enter and blur events that come from nested controls', () => {
    const { press, phases } = setup();
    const field = screen.getByTestId('field');
    expect(fireEvent.keyDown(field, { key: 'Enter' })).toBe(true);
    expect(phases()).toEqual([]);
    press('Enter');
    fireEvent.blur(field);
    expect(phases()).toEqual(['start']);
  });

  it('ignores a repeated Enter', () => {
    const { press, phases } = setup();
    press('Enter', { repeat: true });
    expect(phases()).toEqual([]);
    press('Enter');
    press('Enter', { repeat: true });
    expect(phases()).toEqual(['start']);
  });

  it('emits nothing when only a modifier key changes', () => {
    const { press, phases } = setup();
    press('Enter');
    press('Shift', { shiftKey: true });
    fireEvent.keyUp(window, { key: 'Shift' });
    expect(phases()).toEqual(['start']);
  });

  it.each<[string, HarnessOptions]>([
    ['it is disabled', { disabled: true }],
    ['no operation is allowed', { constraints: { operations: [] } }],
  ])('does not start when %s', (_name, options) => {
    const { state, press, phases } = setup(options);
    expect(press('Enter')).toBe(true);
    expect(phases()).toEqual([]);
    expect(state.result.isActive).toBe(false);
  });

  it.each<[NonNullable<UseFrameOptions['constraints']>, string]>([
    [{ operations: ['rotate', 'move'] }, 'move'],
    [{ operations: ['rotate', 'resize'] }, 'resize'],
    [{ operations: ['rotate'] }, 'rotate'],
  ])('with %j starts as %s', (constraints, kind) => {
    const { press, transactions } = setup({ constraints });
    press('Enter');
    expect(transactions()[0]?.kind).toBe(kind);
  });

  it('stays live when a key asks for an operation that is not allowed', () => {
    const { state, press, phases } = setup({ constraints: { operations: ['move'] } });
    press('Enter');
    press('ArrowRight', { altKey: true });
    press(']', { ctrlKey: true });
    expect(phases()).toEqual(['start']);
    expect(state.result.frame).toEqual(start);
  });

  it('stays cancelled when the app cancels from onChange', () => {
    const { state, press, onFrame, phases } = setup();
    onFrame.mockImplementationOnce(() => state.result.cancel());
    press('Enter');
    press('ArrowRight');
    expect(phases()).toEqual(['start', 'cancel']);
    expect(state.result.isActive).toBe(false);
  });

  it('ends before a pointer interaction starts from the moved frame', () => {
    const { state, box, press, transactions } = setup();
    press('Enter');
    press('ArrowRight');
    expect(state.result.isActive).toBe(true);
    fireEvent.pointerDown(box, pointer(0, 0));
    fireEvent.pointerMove(box, pointer(9, 0));
    const all = transactions();
    expect(all.map(({ phase, source }) => [phase, source])).toEqual([
      ['start', 'keyboard'],
      ['update', 'keyboard'],
      ['end', 'keyboard'],
      ['start', 'pointer'],
    ]);
    expect(all[3]?.id).not.toBe(all[2]?.id);
    expect(all[3]?.initial.x).toBe(11);
    expect(state.result.transaction).toBe(all[3]);
    fireEvent.pointerUp(box, pointer(30, 0));
    expect(state.result.frame.x).toBe(41);
  });

  it('survives a pointer down that cannot start an interaction', () => {
    const { box, press, phases } = setup();
    press('Enter');
    fireEvent.pointerDown(box, { ...pointer(0, 0), button: 2 });
    fireEvent.pointerDown(screen.getByTestId('field'), pointer(0, 0));
    expect(phases()).toEqual(['start']);
  });

  it.each<[string, (harness: ReturnType<typeof setup>) => void]>([
    ['cancel() is called', ({ state }) => act(() => state.result.cancel())],
    ['it becomes disabled', ({ update }) => update({ disabled: true })],
    ['it unmounts', ({ unmount }) => unmount()],
  ])('cancels once when %s', (_name, interrupt) => {
    const harness = setup();
    harness.press('Enter');
    harness.press('ArrowRight');
    interrupt(harness);
    expect(harness.phases()).toEqual(['start', 'update', 'cancel']);
    expect(harness.onFrame.mock.calls.map(([frame]) => frame.x)).toEqual([11, 10]);
  });

  it.each<[string, string, (harness: ReturnType<typeof setup>) => void]>([
    ['goes back', 'cancel() is called', ({ state }) => act(() => state.result.cancel())],
    ['stays', 'it becomes disabled', ({ update }) => update({ disabled: true })],
    ['stays', 'it unmounts', ({ unmount }) => unmount()],
  ])('%s when %s while a key is held', (outcome, _reason, interrupt) => {
    const harness = setup();
    harness.press('ArrowRight');
    interrupt(harness);
    const goesBack = outcome === 'goes back';
    expect(harness.phases()).toEqual(['start', 'update', goesBack ? 'cancel' : 'end']);
    expect(harness.onFrame.mock.lastCall?.[0].x).toBe(goesBack ? 10 : 11);
  });
});
