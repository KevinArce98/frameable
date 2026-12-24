import { describe, expect, it } from 'vitest';
import type { Frame } from 'frameable-core';
import { IDLE_FRAME, allowedOperations, createFrameController, createSurface } from '../src';
import type { FrameOptions, FrameState } from '../src';
import { elementWith, nextFrame, phasesOf, pointer, start, transactionSpy } from './helpers';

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
  return { controller, element, onTransaction, surface, frame: () => frame, state: () => state };
}

describe('createFrameController', () => {
  it('drags with native events and reports its state', async () => {
    const { element, frame, state, onTransaction } = setup({}, 2);
    pointer(element, 'down', 0, 0);
    expect(state().transaction).toMatchObject({ phase: 'start', initial: start });
    pointer(element, 'move', 40, 20);
    await nextFrame();
    expect(frame()).toEqual({ ...start, x: 30, y: 20 });
    pointer(element, 'up', 60, 20);
    expect(frame()).toEqual({ ...start, x: 40, y: 20 });
    expect(state().transaction).toBeNull();
    expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'end']);
  });

  it('handles a press through any object with the fields of a pointer event', () => {
    const { controller, state } = setup();
    const target = elementWith({});
    const press = {
      currentTarget: target,
      target,
      pointerId: 3,
      pointerType: 'pen',
      isPrimary: true,
      button: 0,
      clientX: 0,
      clientY: 0,
      shiftKey: false,
      altKey: false,
      metaKey: false,
      ctrlKey: false,
      defaultPrevented: false,
      preventDefault: () => undefined,
      stopPropagation: () => undefined,
    };
    controller.pointerDown('move', press);
    expect(state().transaction?.phase).toBe('start');
    controller.cancel();
    expect(state().transaction).toBeNull();
  });

  it('does nothing while disabled', () => {
    const { element, onTransaction } = setup({ disabled: true });
    pointer(element, 'down', 0, 0);
    expect(onTransaction).not.toHaveBeenCalled();
  });
});

describe('allowedOperations', () => {
  it('reads a missing list as everything and an empty one as nothing', () => {
    expect(allowedOperations(undefined)).toEqual(['move', 'resize', 'rotate', 'skew']);
    expect(allowedOperations([])).toEqual([]);
    expect(allowedOperations(['rotate'])).toEqual(['rotate']);
  });
});
