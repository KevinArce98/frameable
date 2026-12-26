import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Frame, Transaction } from 'frameable-core';
import { snapToFrames } from 'frameable-core';
import { createFrameController, screenSurface } from '../src';
import type { FrameOptions } from '../src';
import { elementWith, key, pointer } from './helpers';

const base: Frame = { x: 0, y: 100, width: 40, height: 20, rotation: 0 };
const wall: Frame = { x: 100, y: 0, width: 60, height: 300, rotation: 0 };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

function setup(overrides: Partial<FrameOptions> = {}) {
  const state = { frame: base, ended: 0 };
  const written: Frame[] = [];
  const controller = createFrameController({
    options: () => ({
      constraints: { obstacles: [wall] },
      onTransaction: ({ phase }: Transaction) => {
        if (phase === 'end') state.ended += 1;
      },
      ...overrides,
      frame: state.frame,
      onChange: next => {
        state.frame = next;
        written.push(next);
      },
    }),
    surface: () => screenSurface,
    setState: () => undefined,
  });
  const element = elementWith({
    pointerdown: event => controller.pointerDown('move', event),
    pointermove: controller.pointerMove,
    pointerup: controller.pointerUp,
    keydown: controller.keyDown,
  });
  element.tabIndex = 0;
  document.body.append(element);
  return { state, written, element };
}

const moveTo = (element: Element, x: number, y = 0, init: PointerEventInit = {}) => {
  pointer(element, 'move', x, y, init);
  vi.advanceTimersToNextFrame();
};

describe('a frame with obstacles', () => {
  it('slides along one and crosses it past the middle', () => {
    const { state, element } = setup();
    pointer(element, 'down', 0, 0);
    moveTo(element, 90, 10);
    expect(state.frame).toEqual({ ...base, x: 60, y: 110 });
    moveTo(element, 105, 60);
    expect(state.frame).toEqual({ ...base, x: 60, y: 160 });
    moveTo(element, 115, 60);
    expect(state.frame).toEqual({ ...base, x: 160, y: 160 });
    pointer(element, 'up', 115, 60);
    expect(state.frame).toEqual({ ...base, x: 160, y: 160 });
  });

  it('stays on its axis with shift', () => {
    const short = { ...wall, y: 90, height: 40 };
    const { state, element } = setup({ constraints: { obstacles: [short] } });
    pointer(element, 'down', 0, 0);
    moveTo(element, 80, 5, { shiftKey: true });
    expect(state.frame).toEqual({ ...base, x: 60 });
    moveTo(element, 80, 5);
    expect(state.frame).toEqual({ ...base, x: 60, y: 105 });
    moveTo(element, 100, -14);
    expect(state.frame).toEqual({ ...base, x: 100, y: 70 });
  });

  it('is not pushed onto one by a snap', () => {
    const line = { ...base, x: 62, y: 400 };
    const { state, element } = setup({ snap: snapToFrames([line], { centers: false }) });
    pointer(element, 'down', 0, 0);
    moveTo(element, 59);
    expect(state.frame.x).toBe(59);
    moveTo(element, 90);
    expect(state.frame.x).toBe(60);
  });

  it('cannot be pushed through with the keyboard', () => {
    const { state, element } = setup();
    element.focus();
    for (let i = 0; i < 12; i += 1) key(element, 'ArrowRight', { shiftKey: true });
    key(element, 'ArrowRight');
    expect(state.frame).toEqual({ ...base, x: 60 });
    key(element, 'ArrowRight', { altKey: true });
    expect(state.frame).toEqual({ ...base, x: 60 });
    key(element, 'ArrowDown', { altKey: true });
    expect(state.frame).toEqual({ ...base, x: 60, height: 21 });
  });

  it('rests against one when it is thrown at it', () => {
    const { state, written, element } = setup({ inertia: { timeConstant: 200, minSpeed: 10 } });
    pointer(element, 'down', 0, 0);
    for (let x = 6; x <= 48; x += 6) moveTo(element, x);
    pointer(element, 'up', 48, 0);
    expect(state.ended).toBe(0);
    for (let i = 0; i < 200 && state.ended === 0; i += 1) vi.advanceTimersToNextFrame();
    expect(state.ended).toBe(1);
    expect(state.frame).toEqual({ ...base, x: 60 });
    expect(Math.max(...written.map(({ x }) => x))).toBe(60);
  });
});
