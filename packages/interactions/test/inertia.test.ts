import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { snapToGrid } from 'frameable-core';
import type { Frame, Transaction } from 'frameable-core';
import { IDLE_FRAME, createFrameController, createSurface } from '../src';
import type { FrameOptions, FrameState } from '../src';
import { elementWith, key, phasesOf, pointer, start, transactionSpy } from './helpers';

function setup(overrides: Partial<FrameOptions> = {}, zoom = 1) {
  let frame: Frame = start;
  let state: FrameState = IDLE_FRAME;
  const onTransaction = transactionSpy();
  const surface = createSurface({
    element: () => document.createElement('div'),
    viewport: () => ({ zoom }),
  });
  const controller = createFrameController({
    options: () => ({
      onTransaction,
      inertia: true,
      ...overrides,
      frame,
      onChange: next => {
        frame = next;
      },
    }),
    surface: () => surface,
    setState: next => {
      state = next;
    },
  });
  const element = elementWith({
    pointerdown: event => controller.pointerDown('move', event),
    pointermove: controller.pointerMove,
    pointerup: controller.pointerUp,
    pointercancel: controller.pointerCancel,
  });
  document.body.append(element);
  const fling = (init: PointerEventInit = {}) => {
    pointer(element, 'down', 0, 0, init);
    for (const x of [20, 40, 60, 80]) {
      vi.advanceTimersByTime(20);
      pointer(element, 'move', x, 0, init);
    }
    vi.advanceTimersByTime(20);
    pointer(element, 'up', 100, 0, init);
  };
  return { controller, element, fling, onTransaction, frame: () => frame, state: () => state };
}

function stubReducedMotion(matches: boolean) {
  vi.stubGlobal('matchMedia', () => ({ matches }));
}

const settle = () => vi.advanceTimersByTime(5000);

describe('inertia', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it('stops at the release without the option', () => {
    const { fling, frame, state } = setup({ inertia: undefined });
    fling();
    expect(state().transaction).toBeNull();
    settle();
    expect(frame().x).toBe(110);
  });

  it('keeps going, slows down and rests at speed times the time constant', () => {
    const { fling, frame, state } = setup();
    fling();
    const seen = [frame().x];
    for (let index = 0; index < 5; index += 1) {
      vi.advanceTimersByTime(100);
      seen.push(frame().x);
    }
    const steps = seen.slice(1).map((x, index) => x - (seen[index] ?? 0));
    expect(state().transaction?.phase).toBe('update');
    expect(steps.every((step, index) => index === 0 || step < (steps[index - 1] ?? 0))).toBe(true);
    settle();
    expect(state().transaction).toBeNull();
    expect(frame().x).toBeCloseTo(310);
  });

  it('is one transaction with a single end', () => {
    const { fling, onTransaction } = setup();
    fling();
    settle();
    const phases = phasesOf(onTransaction);
    expect(phases[0]).toBe('start');
    expect(phases.at(-1)).toBe('end');
    expect(phases.filter(phase => phase !== 'update')).toEqual(['start', 'end']);
    expect(new Set(onTransaction.mock.calls.map(([{ id }]) => id)).size).toBe(1);
    expect(onTransaction.mock.lastCall?.[0]).toMatchObject({ initial: start, delta: { x: 300 } });
  });

  it('covers the same screen distance under zoom', () => {
    const { fling, frame } = setup({}, 2);
    fling();
    settle();
    expect(frame().x).toBeCloseTo(160);
  });

  it('stops at the bounds and ends there', () => {
    const { fling, frame, state } = setup({
      constraints: { bounds: { x: 0, y: 0, width: 250, height: 200, rotation: 0 } },
    });
    fling();
    vi.advanceTimersByTime(200);
    expect(state().transaction).toBeNull();
    expect(frame().x).toBe(150);
  });

  it('rests on a snapped position', () => {
    const { fling, frame } = setup({ snap: snapToGrid(48), snapThreshold: 24 });
    fling();
    settle();
    expect(frame().x % 48).toBe(0);
    expect(frame().x).toBeGreaterThan(200);
  });

  it('keeps the axis lock of the release', () => {
    const { element, frame } = setup();
    pointer(element, 'down', 0, 0, { shiftKey: true });
    vi.advanceTimersByTime(20);
    pointer(element, 'up', 40, 10, { shiftKey: true });
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift' }));
    settle();
    expect(frame().x).toBeGreaterThan(100);
    expect(frame().y).toBe(start.y);
  });

  it('stays on the allowed axis', () => {
    const { element, frame } = setup({ constraints: { axis: 'x' } });
    pointer(element, 'down', 0, 0);
    vi.advanceTimersByTime(20);
    pointer(element, 'up', 40, 40);
    settle();
    expect(frame().x).toBeGreaterThan(100);
    expect(frame().y).toBe(start.y);
  });

  it('drops the copy of Alt once, where the glide stops', () => {
    const onDuplicate = vi.fn<(transaction: Transaction) => void>();
    const { fling, frame } = setup({ onDuplicate });
    fling({ altKey: true });
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Alt' }));
    vi.advanceTimersByTime(100);
    expect(onDuplicate).not.toHaveBeenCalled();
    settle();
    expect(onDuplicate).toHaveBeenCalledTimes(1);
    expect(onDuplicate.mock.lastCall?.[0]).toMatchObject({ initial: start, frame: frame() });
  });

  it('leaves no copy on Escape', () => {
    const onDuplicate = vi.fn<(transaction: Transaction) => void>();
    const { fling, frame } = setup({ onDuplicate });
    fling({ altKey: true });
    vi.advanceTimersByTime(100);
    expect(key(window, 'Escape').defaultPrevented).toBe(true);
    settle();
    expect(onDuplicate).not.toHaveBeenCalled();
    expect(frame()).toEqual(start);
  });

  it('ends where it is on a new press', () => {
    const { fling, frame, state, onTransaction } = setup();
    fling();
    vi.advanceTimersByTime(100);
    const { x } = frame();
    pointer(document.body, 'down', 500, 500, { pointerId: 2 });
    expect(state().transaction).toBeNull();
    expect(phasesOf(onTransaction).at(-1)).toBe('end');
    settle();
    expect(frame().x).toBe(x);
    expect(x).toBeGreaterThan(110);
  });

  it('starts a new drag when the press is on the gliding frame', () => {
    const { element, fling, onTransaction } = setup();
    fling();
    vi.advanceTimersByTime(100);
    pointer(element, 'down', 0, 0);
    expect(phasesOf(onTransaction).at(-1)).toBe('end');
    pointer(element, 'move', 9, 0);
    expect(phasesOf(onTransaction).slice(-2)).toEqual(['end', 'start']);
  });

  it('goes back to the initial frame on Escape', () => {
    const { fling, frame, state, onTransaction } = setup();
    fling();
    vi.advanceTimersByTime(100);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(state().transaction).toBeNull();
    expect(phasesOf(onTransaction).at(-1)).toBe('cancel');
    settle();
    expect(frame()).toEqual(start);
  });

  it.each<[string, (element: HTMLElement) => unknown]>([
    ['Escape', () => key(window, 'Escape')],
    ['the browser', element => pointer(element, 'cancel', 60, 0)],
  ])('does not glide when a fast drag is cancelled by %s', (_, stop) => {
    const { element, frame, state } = setup();
    pointer(element, 'down', 0, 0);
    for (const x of [20, 40, 60]) {
      vi.advanceTimersByTime(20);
      pointer(element, 'move', x, 0);
    }
    stop(element);
    expect(state().transaction).toBeNull();
    settle();
    expect(frame()).toEqual(start);
  });

  it('ends where it is when the hook is interrupted', () => {
    const { controller, fling, frame, onTransaction } = setup();
    fling();
    vi.advanceTimersByTime(100);
    const { x } = frame();
    controller.interrupt();
    settle();
    expect(phasesOf(onTransaction).at(-1)).toBe('end');
    expect(frame().x).toBe(x);
  });

  it('goes back to the start when the app cancels it', () => {
    const { controller, fling, frame, onTransaction } = setup();
    fling();
    vi.advanceTimersByTime(100);
    expect(frame().x).toBeGreaterThan(start.x);
    controller.cancel();
    settle();
    expect(phasesOf(onTransaction).at(-1)).toBe('cancel');
    expect(frame()).toEqual(start);
  });

  it('ignores the pointer that hovers over the gliding frame', () => {
    const { element, fling, frame } = setup();
    fling();
    pointer(element, 'move', 0, 300);
    pointer(element, 'cancel', 0, 300);
    settle();
    expect(frame().x).toBeCloseTo(310);
    expect(frame().y).toBe(start.y);
  });

  it('does not glide when the release was never seen', () => {
    const { element, frame, state } = setup();
    pointer(element, 'down', 0, 0);
    for (const x of [20, 40, 60]) {
      vi.advanceTimersByTime(20);
      pointer(element, 'move', x, 0);
    }
    pointer(document.body, 'move', 80, 0, { pointerType: 'mouse', buttons: 0 });
    expect(state().transaction).toBeNull();
    settle();
    expect(frame().x).toBe(70);
  });

  it('does not glide for people who prefer reduced motion', () => {
    stubReducedMotion(true);
    const { fling, frame, state } = setup();
    fling();
    expect(state().transaction).toBeNull();
    expect(frame().x).toBe(110);
  });

  it('does not glide after a pause, a click or a slow release', () => {
    const { element, frame, state } = setup();
    pointer(element, 'down', 0, 0);
    vi.advanceTimersByTime(20);
    pointer(element, 'move', 50, 0);
    vi.advanceTimersByTime(300);
    pointer(element, 'up', 50, 0);
    expect(state().transaction).toBeNull();
    expect(frame().x).toBe(60);

    pointer(element, 'down', 0, 0);
    pointer(element, 'up', 0, 0);
    expect(state().transaction).toBeNull();
    expect(frame().x).toBe(60);
  });

  it('takes the time constant and the speed limits', () => {
    const short = setup({ inertia: { timeConstant: 100 } });
    short.fling();
    settle();
    expect(short.frame().x).toBeCloseTo(210);
    const capped = setup({ inertia: { maxSpeed: 500 } });
    capped.fling();
    settle();
    expect(capped.frame().x).toBeCloseTo(210);
    const picky = setup({ inertia: { minSpeed: 1500 } });
    picky.fling();
    expect(picky.state().transaction).toBeNull();
  });
});
