import { expect, it } from 'vitest';
import type { Frame } from 'frameable-core';
import { createPinchController, createSurface } from '../src';
import type { PinchOptions } from '../src';
import { elementWith, nextFrame, phasesOf, pointer, start, transactionSpy } from './helpers';

const finger = (pointerId: number) => ({
  pointerId,
  pointerType: 'touch',
  isPrimary: pointerId === 1,
});

function setup() {
  let frame: Frame = start;
  let isActive = false;
  const settings: Pick<PinchOptions, 'disabled' | 'controllers'> = {
    disabled: false,
    controllers: [],
  };
  const onTransaction = transactionSpy();
  const surface = createSurface({ element: () => null, viewport: () => undefined });
  const controller = createPinchController({
    options: () => ({
      ...settings,
      frame,
      onTransaction,
      onChange: next => {
        frame = next;
      },
    }),
    surface: () => surface,
    setState: next => {
      isActive = next;
    },
  });
  const element = elementWith({
    pointerdown: controller.pointerDownCapture,
    pointermove: controller.pointerMoveCapture,
    pointerup: controller.pointerUpCapture,
    pointercancel: controller.pointerCancelCapture,
  });
  return {
    controller,
    element,
    settings,
    onTransaction,
    frame: () => frame,
    isActive: () => isActive,
  };
}

it('pinches with two native touch pointers', async () => {
  const { element, frame, isActive, onTransaction } = setup();
  pointer(element, 'down', 10, 35, finger(1));
  pointer(element, 'down', 110, 35, finger(2));
  expect(isActive()).toBe(false);
  pointer(element, 'move', 210, 35, finger(2));
  await nextFrame();
  expect(isActive()).toBe(true);
  expect(frame()).toMatchObject({ width: 200, height: 100 });
  pointer(element, 'up', 210, 35, finger(2));
  expect(isActive()).toBe(false);
  expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'end']);
});

it('keeps a contact while it is disabled, even if it is canceled on every toggle', () => {
  const { controller, element, settings, onTransaction } = setup();
  settings.disabled = true;
  pointer(element, 'down', 10, 35, finger(1));
  controller.cancel();
  settings.disabled = false;
  controller.cancel();
  pointer(element, 'down', 110, 35, finger(2));
  pointer(element, 'up', 210, 35, finger(2));
  expect(phasesOf(onTransaction)).toEqual(['start', 'end']);
});

it('cancels every other controller before it starts', () => {
  const { element, settings, onTransaction } = setup();
  const canceled: string[] = [];
  settings.controllers = ['drag', 'marquee'].map(name => ({
    cancel: () => {
      expect(onTransaction).not.toHaveBeenCalled();
      canceled.push(name);
    },
  }));
  pointer(element, 'down', 10, 35, finger(1));
  pointer(element, 'down', 110, 35, finger(2));
  expect(canceled).toEqual(['drag', 'marquee']);
});
