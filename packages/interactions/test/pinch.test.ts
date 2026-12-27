import { describe, expect, it } from 'vitest';
import {
  containsPoint,
  snapToFrames,
  snapToGrid,
  snapToRotation,
  snapToSizes,
} from 'frameable-core';
import type { Frame, Guide, Operation, Snapper } from 'frameable-core';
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
  let guides: Guide[] = [];
  const settings: Pick<
    PinchOptions,
    | 'disabled'
    | 'controllers'
    | 'snap'
    | 'snapThreshold'
    | 'constraints'
    | 'canStart'
    | 'rotationThreshold'
  > = {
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
      ({ isActive, guides } = next);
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
    guides: () => guides,
  };
}

it('does not count a finger on an ignored part of the frame', async () => {
  const { element, frame, onTransaction } = setup();
  const map = element.appendChild(document.createElement('div'));
  map.toggleAttribute('data-frameable-ignore');
  const tile = map.appendChild(document.createElement('span'));
  pointer(tile, 'down', 10, 35, finger(1));
  pointer(element, 'down', 110, 35, finger(2));
  pointer(element, 'move', 210, 35, finger(2));
  await nextFrame();
  expect(frame()).toEqual(start);
  pointer(element, 'down', 10, 35, finger(3));
  pointer(element, 'move', 310, 35, finger(2));
  await nextFrame();
  expect(frame().width).toBeGreaterThan(start.width);
  pointer(element, 'up', 310, 35, finger(2));
  expect(phasesOf(onTransaction).at(-1)).toBe('end');
});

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

it('measures the size it snapped to until the frame moves on', async () => {
  const { element, settings, frame, guides } = setup();
  settings.snap = snapToSizes([{ x: 400, y: 400, width: 120, height: 60, rotation: 0 }]);
  pointer(element, 'down', 10, 35, finger(1));
  pointer(element, 'down', 110, 35, finger(2));
  pointer(element, 'move', 128, 35, finger(2));
  await nextFrame();
  expect(frame().width).toBeCloseTo(120);
  expect(guides().map(({ kind }) => kind)).toEqual(['size', 'size']);
  pointer(element, 'move', 180, 35, finger(2));
  await nextFrame();
  expect(guides()).toEqual([]);
  pointer(element, 'up', 180, 35, finger(2));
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

describe('snapping', () => {
  const press = (element: HTMLElement) => {
    pointer(element, 'down', 10, 35, finger(1));
    pointer(element, 'down', 110, 35, finger(2));
  };
  const other: Frame = { x: 300, y: 300, width: 50, height: 50, rotation: 0 };

  it('aligns the scaled frame and reports the guides until it ends', async () => {
    const { element, settings, frame, guides, onTransaction } = setup();
    settings.snap = snapToFrames([other]);
    press(element);
    pointer(element, 'move', 297, 35, finger(2));
    await nextFrame();
    expect(frame().x + frame().width).toBeCloseTo(300);
    expect(frame().width).toBeCloseTo(287);
    expect(guides()).toMatchObject([{ axis: 'x', position: 300 }]);
    pointer(element, 'up', 297, 35, finger(2));
    expect(guides()).toEqual([]);
    expect(onTransaction.mock.lastCall?.[0]).toMatchObject({ phase: 'end', frame: frame() });
    expect(frame().x + frame().width).toBeCloseTo(300);
  });

  it('snaps the angle around the center', () => {
    const { element, settings, frame } = setup();
    settings.snap = snapToRotation([0]);
    press(element);
    pointer(element, 'up', 110, 38, finger(2));
    expect(frame().rotation).toBe(0);
    expect(frame().height / frame().width).toBeCloseTo(0.5);
  });

  it('keeps the ratio on a grid', () => {
    const { element, settings, frame } = setup();
    settings.snap = snapToGrid(20);
    press(element);
    pointer(element, 'up', 157, 35, finger(2));
    expect(frame().width).toBeCloseTo(140);
    expect(frame().height).toBeCloseTo(70);
    expect(frame().x % 20).toBeCloseTo(0);
  });

  it('asks the snappers only for allowed operations', () => {
    const { element, settings } = setup();
    const kinds: Operation[] = [];
    const spy: Snapper = (_, { kind }) => {
      kinds.push(kind);
      return null;
    };
    settings.snap = spy;
    settings.constraints = { operations: ['resize'] };
    press(element);
    pointer(element, 'up', 157, 60, finger(2));
    expect([...new Set(kinds)]).toEqual(['resize']);
  });

  it('stays on its axis and off while Command is held', () => {
    const free = setup();
    free.settings.snap = snapToFrames([{ ...other, x: 0, y: 12 }]);
    free.settings.constraints = { axis: 'x', operations: ['move'] };
    press(free.element);
    pointer(free.element, 'up', 112, 35, finger(2));
    expect(free.frame().y).toBe(10);

    const held = setup();
    held.settings.snap = snapToGrid(20);
    press(held.element);
    pointer(held.element, 'up', 157, 35, { ...finger(2), metaKey: true });
    expect(held.frame().width).toBeCloseTo(147);
  });

  it('does not snap a pinch that never moves', () => {
    const { element, settings, frame, onTransaction } = setup();
    settings.snap = snapToGrid(64);
    press(element);
    pointer(element, 'up', 110, 35, finger(2));
    expect(frame()).toBe(start);
    expect(onTransaction).not.toHaveBeenCalled();
  });
});

it('starts again when the finger that lifted comes back', async () => {
  const { element, frame, onTransaction } = setup();
  pointer(element, 'down', 10, 35, finger(1));
  pointer(element, 'down', 110, 35, finger(2));
  pointer(element, 'move', 210, 35, finger(2));
  await nextFrame();
  pointer(element, 'up', 210, 35, finger(2));
  expect(frame().width).toBe(200);
  pointer(element, 'move', 60, 35, finger(1));
  await nextFrame();
  expect(frame().width).toBe(200);
  pointer(element, 'down', 160, 35, { ...finger(3), isPrimary: false });
  pointer(element, 'move', 210, 35, finger(3));
  await nextFrame();
  expect(frame().width).toBeCloseTo(300);
  pointer(element, 'up', 60, 35, finger(1));
  expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'end', 'start', 'update', 'end']);
});

describe('fingers that the app may refuse', () => {
  it('asks where they are on the surface before it starts', () => {
    const { element, settings, isActive, frame } = setup();
    const asked: unknown[] = [];
    settings.canStart = fingers => {
      asked.push(fingers);
      return containsPoint(frame(), fingers[0]);
    };
    pointer(element, 'down', 300, 300, finger(1));
    const refused = pointer(element, 'down', 360, 300, finger(2));
    expect(refused.defaultPrevented).toBe(false);
    expect(isActive()).toBe(false);
    pointer(element, 'up', 360, 300, finger(2));
    pointer(element, 'up', 300, 300, finger(1));
    pointer(element, 'down', 20, 35, finger(1));
    expect(pointer(element, 'down', 360, 300, finger(2)).defaultPrevented).toBe(true);
    expect(asked).toEqual([
      [
        { x: 300, y: 300 },
        { x: 360, y: 300 },
      ],
      [
        { x: 20, y: 35 },
        { x: 360, y: 300 },
      ],
    ]);
  });
});

it('turns only past its threshold', async () => {
  const { element, settings, frame } = setup();
  settings.rotationThreshold = 20;
  pointer(element, 'down', 10, 35, finger(1));
  pointer(element, 'down', 110, 35, finger(2));
  pointer(element, 'move', 110, 50, finger(2));
  await nextFrame();
  expect(frame().rotation).toBe(0);
  pointer(element, 'move', 10, 135, finger(2));
  await nextFrame();
  expect(frame().rotation).toBeCloseTo((70 * 180) / 160);
  pointer(element, 'up', 10, 135, finger(2));
});
