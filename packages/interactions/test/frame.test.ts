import { describe, expect, it, vi } from 'vitest';
import { snapToFrames, snapToGrid } from 'frameable-core';
import type { Frame, Snapper, Transaction } from 'frameable-core';
import { IDLE_FRAME, allowedOperations, createFrameController, createSurface } from '../src';
import type { FrameOptions, FrameState } from '../src';
import { elementWith, key, nextFrame, phasesOf, pointer, start, transactionSpy } from './helpers';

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
    keydown: controller.keyDown,
  });
  return { controller, element, onTransaction, surface, frame: () => frame, state: () => state };
}

describe('createFrameController', () => {
  it('drags with native events and reports its state', async () => {
    const { element, frame, state, onTransaction } = setup({}, 2);
    pointer(element, 'down', 0, 0);
    expect(state().transaction).toBeNull();
    pointer(element, 'move', 40, 20);
    expect(state().transaction).toMatchObject({ phase: 'start', initial: start });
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
      buttons: 1,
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
    controller.pointerMove({ ...press, clientX: 9 });
    expect(state().transaction?.phase).toBe('start');
    controller.cancel();
    expect(state().transaction).toBeNull();
  });

  it('finds a control under such a press, and takes its keys', () => {
    const { controller, onTransaction } = setup();
    const target = elementWith({});
    const field = target.appendChild(document.createElement('input'));
    const nothing = () => undefined;
    const event = {
      currentTarget: target,
      pointerId: 3,
      pointerType: 'mouse',
      isPrimary: true,
      button: 0,
      buttons: 1,
      clientX: 0,
      clientY: 0,
      shiftKey: false,
      altKey: false,
      metaKey: false,
      ctrlKey: false,
      repeat: false,
      defaultPrevented: false,
      preventDefault: nothing,
      stopPropagation: nothing,
    };
    expect(controller.pointerDown('move', { ...event, target: field })).toBe(false);
    for (const name of ['Enter', 'ArrowRight', 'Escape'])
      controller.keyDown({ ...event, target, key: name });
    expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'cancel']);
  });

  it('does nothing while disabled', () => {
    const { element, onTransaction } = setup({ disabled: true });
    pointer(element, 'down', 0, 0);
    expect(onTransaction).not.toHaveBeenCalled();
  });
});

describe('a locked axis', () => {
  it('holds for the pointer, snapping and the arrows', () => {
    const { element, frame } = setup({ constraints: { axis: 'x' }, snap: snapToGrid(7) });
    pointer(element, 'down', 0, 0);
    pointer(element, 'up', 19, 40);
    expect(frame()).toEqual({ ...start, x: 28 });
    key(element, 'ArrowDown');
    key(element, 'ArrowRight');
    expect(frame()).toEqual({ ...start, x: 29 });
  });
});

describe('snapping with Cmd or Ctrl held', () => {
  it.each(['ctrlKey', 'metaKey'])('is off while %s is down', async modifier => {
    const { element, frame, state } = setup({
      snap: candidate => ({
        frame: { ...candidate, x: 50 },
        guides: [{ axis: 'x', position: 50 }],
      }),
    });
    pointer(element, 'down', 0, 0);
    pointer(element, 'move', 33, 0);
    await nextFrame();
    expect(frame().x).toBe(50);
    expect(state().guides).toHaveLength(1);
    key(window, 'Control', { [modifier]: true });
    await nextFrame();
    expect(frame().x).toBe(43);
    expect(state().guides).toEqual([]);
    key(window, 'Control', { type: 'keyup' });
    await nextFrame();
    expect(frame().x).toBe(50);
    pointer(element, 'up', 33, 0);
  });

  it('stays on when modifiers are turned off', () => {
    const { element, frame } = setup({ snap: snapToGrid(50), modifiers: false });
    pointer(element, 'down', 0, 0);
    pointer(element, 'up', 33, 0, { ctrlKey: true });
    expect(frame().x).toBe(50);
  });
});

describe('keyboard steps', () => {
  it('replace the defaults for moving, resizing and rotating', () => {
    const { element, frame } = setup({
      keyboardSteps: { distance: 4, largeDistance: 40, angle: 2, largeAngle: 45 },
    });
    key(element, 'ArrowRight');
    key(element, 'ArrowDown', { shiftKey: true });
    key(element, 'ArrowRight', { altKey: true });
    key(element, ']', { ctrlKey: true });
    key(element, '}', { ctrlKey: true, shiftKey: true });
    expect(frame()).toEqual({ x: 14, y: 50, width: 104, height: 50, rotation: 47 });
  });

  it('keep the default of the ones left out', () => {
    const { element, frame } = setup({ keyboardSteps: { distance: 0.5 } });
    key(element, 'ArrowRight');
    key(element, 'ArrowRight', { shiftKey: true });
    expect(frame().x).toBe(20.5);
  });
});

describe('flipping', () => {
  it('tells snappers which handle leads after the flip', () => {
    const handles: unknown[] = [];
    const record: Snapper = (_, { handle }) => {
      handles.push(handle);
      return null;
    };
    const { controller, frame } = setup({ constraints: { flip: true }, snap: record });
    const handle = elementWith({
      pointerdown: event => controller.pointerDown('resize', event, 'se'),
      pointerup: controller.pointerUp,
    });
    pointer(handle, 'down', 110, 60);
    pointer(handle, 'up', -40, 60);
    expect(frame()).toEqual({ ...start, x: -40, width: 50, flipX: true, flipY: false });
    expect(handles).toEqual(['sw']);
  });

  it('undoes itself in a frame that the app mutates in place', async () => {
    const { controller, frame, onTransaction } = setup({ constraints: { flip: true } });
    const stored: Frame = { ...start };
    const handle = elementWith({
      pointerdown: event => controller.pointerDown('resize', event, 'e'),
      pointermove: controller.pointerMove,
    });
    pointer(handle, 'down', 110, 35);
    pointer(handle, 'move', -40, 35);
    await nextFrame();
    expect(Object.assign(stored, frame())).toMatchObject({ flipX: true });
    pointer(handle, 'move', 90, 35);
    await nextFrame();
    expect(Object.assign(stored, frame())).toEqual({
      ...start,
      width: 80,
      flipX: false,
      flipY: false,
    });
    controller.cancel();
    expect(onTransaction.mock.lastCall?.[0].initial).toEqual({
      ...start,
      flipX: false,
      flipY: false,
    });
  });

  it('does not happen from the keyboard', () => {
    const { element, frame } = setup({ constraints: { flip: true } });
    for (let i = 0; i < 7; i += 1) key(element, 'ArrowUp', { altKey: true, shiftKey: true });
    expect(frame()).toEqual({ ...start, height: 0 });
  });
});

describe('an ignored part of a frame', () => {
  it.each([undefined, '.mine', false] as const)(
    'never drags it, with %s as interactiveSelector',
    interactiveSelector => {
      const { element, frame } = setup({ interactiveSelector });
      const ignored = element.appendChild(document.createElement('div'));
      ignored.toggleAttribute('data-frameable-ignore');
      const drag = (target: Element) => {
        pointer(target, 'down', 0, 0);
        pointer(target, 'up', 30, 0);
      };
      drag(ignored.appendChild(document.createElement('span')));
      expect(frame()).toEqual(start);
      drag(element.appendChild(document.createElement('span')));
      expect(frame().x).toBe(start.x + 30);
    }
  );
});

describe('stopping a frame from code', () => {
  const hold = (element: HTMLElement) => {
    key(element, 'ArrowRight');
    key(element, 'ArrowRight', { repeat: true });
  };

  it('restores the frame when a held key is cancelled, and ignores the key until its release', () => {
    const { controller, element, frame, onTransaction } = setup();
    hold(element);
    expect(frame().x).toBe(start.x + 2);
    controller.cancel();
    expect(frame()).toEqual(start);
    expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'update', 'cancel']);
    expect(key(element, 'ArrowRight', { repeat: true }).defaultPrevented).toBe(true);
    expect(frame()).toEqual(start);
    key(window, 'ArrowRight', { type: 'keyup' });
    key(element, 'ArrowRight');
    expect(frame().x).toBe(start.x + 1);
  });

  it('takes another key right after it cancels one', () => {
    const { controller, element, frame } = setup();
    hold(element);
    controller.cancel();
    key(element, 'ArrowDown');
    expect(frame()).toEqual({ ...start, y: start.y + 1 });
    key(element, 'ArrowRight', { repeat: true });
    expect(frame()).toEqual({ ...start, x: start.x + 1, y: start.y + 1 });
  });

  it('keeps what a held key did when the hook is interrupted, and nothing else', () => {
    const held = setup();
    hold(held.element);
    held.controller.interrupt();
    expect(held.frame().x).toBe(start.x + 2);
    expect(phasesOf(held.onTransaction).at(-1)).toBe('end');

    const open = setup();
    key(open.element, 'Enter');
    hold(open.element);
    open.controller.interrupt();
    expect(open.frame()).toEqual(start);
    expect(phasesOf(open.onTransaction).at(-1)).toBe('cancel');
  });
});

describe('the kind of a keyboard transaction', () => {
  const kindsAfter = (keys: [string, KeyboardEventInit?][]) => {
    const { element, onTransaction } = setup();
    key(element, 'Enter');
    for (const [name, init] of keys) key(element, name, init);
    key(element, 'Enter');
    return onTransaction.mock.calls.map(([{ kind }]) => kind);
  };

  it('says at the end what changed, not what the last key did', () => {
    const resize: [string, KeyboardEventInit] = ['ArrowRight', { altKey: true }];
    const rotate: [string, KeyboardEventInit] = [']', { ctrlKey: true }];
    expect(kindsAfter([resize, rotate, ['ArrowRight']])).toEqual([
      'move',
      'resize',
      'rotate',
      'move',
      'resize',
    ]);
    expect(kindsAfter([rotate, ['ArrowRight']]).at(-1)).toBe('rotate');
    expect(kindsAfter([['ArrowRight']]).at(-1)).toBe('move');
  });

  it('is the one of the last key when nothing changed', () => {
    const wider: [string, KeyboardEventInit] = ['ArrowRight', { altKey: true }];
    const narrower: [string, KeyboardEventInit] = ['ArrowLeft', { altKey: true }];
    expect(kindsAfter([wider, narrower]).at(-1)).toBe('resize');
  });
});

describe('transform', () => {
  it('is one programmatic transaction with the kind of the change', () => {
    const { controller, frame, onTransaction } = setup();
    controller.transform({ x: 40 });
    expect(frame()).toEqual({ ...start, x: 40 });
    expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'end']);
    expect(onTransaction.mock.lastCall?.[0]).toMatchObject({
      source: 'programmatic',
      kind: 'move',
      initial: start,
      delta: { x: 30 },
    });
    controller.transform({ rotation: 20 });
    expect(onTransaction.mock.lastCall?.[0].kind).toBe('rotate');
    controller.transform({ width: 20, x: 0 });
    expect(onTransaction.mock.lastCall?.[0].kind).toBe('resize');
    controller.transform({ flipX: true });
    expect(onTransaction.mock.lastCall?.[0].kind).toBe('resize');
  });

  it('is a skew with both fields when only the skew changes', () => {
    const { controller, frame, onTransaction } = setup();
    controller.transform({ skewX: 10 });
    expect(frame()).toEqual({ ...start, skewX: 10, skewY: 0 });
    expect(onTransaction.mock.lastCall?.[0]).toMatchObject({
      kind: 'skew',
      initial: { ...start, skewX: 0, skewY: 0 },
      delta: { skewX: 10 },
    });
  });

  it('skips a change to the same frame, a live drag and a disabled frame', () => {
    const { controller, element, onTransaction } = setup();
    controller.transform({ x: start.x });
    expect(onTransaction).not.toHaveBeenCalled();
    pointer(element, 'down', 0, 0);
    pointer(element, 'move', 9, 0);
    onTransaction.mockClear();
    controller.transform({ x: 90 });
    expect(onTransaction).not.toHaveBeenCalled();
    controller.cancel();
    const locked = setup({ disabled: true });
    locked.controller.transform({ x: 90 });
    expect(locked.frame()).toEqual(start);
  });

  it('applies the constraints when asked', () => {
    const { controller, frame, onTransaction } = setup({
      constraints: { maxWidth: 80, aspectRatio: 'preserve' },
    });
    controller.transform({ width: 200 }, { constrain: true });
    expect(frame()).toEqual({ ...start, width: 80, height: 40 });
    onTransaction.mockClear();
    controller.transform({ width: 300 }, { constrain: true });
    expect(onTransaction).not.toHaveBeenCalled();
    controller.transform({ width: 200 });
    expect(frame().width).toBe(200);
  });

  it('confirms a live keyboard transaction first', () => {
    const { controller, element, frame, onTransaction } = setup();
    key(element, 'Enter');
    key(element, 'ArrowRight');
    controller.transform({ y: 0 });
    expect(frame()).toEqual({ ...start, x: 11, y: 0 });
    expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'end', 'start', 'update', 'end']);
  });
});

describe('duplicating', () => {
  const duplicateSpy = () => vi.fn<(transaction: Transaction) => void>();

  it('marks a move with Alt and reports it once, before the end', async () => {
    const onDuplicate = duplicateSpy();
    const { element, frame, state, onTransaction } = setup({ onDuplicate });
    pointer(element, 'down', 0, 0, { altKey: true });
    pointer(element, 'move', 20, 0, { altKey: true });
    await nextFrame();
    expect(state().transaction?.duplicate).toBe(true);
    key(window, 'Alt', { type: 'keyup' });
    await nextFrame();
    expect(state().transaction).not.toHaveProperty('duplicate');
    onDuplicate.mockImplementation(() => {
      expect(phasesOf(onTransaction)).not.toContain('end');
    });
    pointer(element, 'up', 30, 0, { altKey: true });
    expect(onDuplicate).toHaveBeenCalledOnce();
    expect(onDuplicate.mock.lastCall?.[0]).toMatchObject({ initial: start, frame: frame() });
    expect(onTransaction.mock.lastCall?.[0]).toMatchObject({ phase: 'end', duplicate: true });
  });

  it.each<[string, Partial<FrameOptions>, PointerEventInit, 'up' | 'cancel', number]>([
    ['without Alt', {}, {}, 'up', 30],
    ['when canceled', {}, { altKey: true }, 'cancel', 30],
    ['after a click', {}, { altKey: true }, 'up', 0],
    ['when modifiers are off', { modifiers: false }, { altKey: true }, 'up', 30],
  ])('does not happen %s', (_, overrides, init, end, x) => {
    const onDuplicate = duplicateSpy();
    const { element, onTransaction } = setup({ onDuplicate, ...overrides });
    pointer(element, 'down', 0, 0, init);
    pointer(element, 'move', x, 0, init);
    pointer(element, end, x, 0, init);
    expect(onDuplicate).not.toHaveBeenCalled();
    expect(onTransaction.mock.calls.some(([{ duplicate }]) => duplicate)).toBe(false);
  });

  it('is not reported to an app that does not handle it', () => {
    const { element, onTransaction } = setup();
    pointer(element, 'down', 0, 0, { altKey: true });
    pointer(element, 'up', 30, 0, { altKey: true });
    expect(onTransaction.mock.lastCall?.[0]).not.toHaveProperty('duplicate');
  });
});

describe('allowedOperations', () => {
  it('reads a missing list as everything and an empty one as nothing', () => {
    expect(allowedOperations(undefined)).toEqual(['move', 'resize', 'rotate', 'skew']);
    expect(allowedOperations([])).toEqual([]);
    expect(allowedOperations(['rotate'])).toEqual(['rotate']);
  });
});

it('reports the guides again when they stand for other frames, not for equal ones', async () => {
  const first = { ...start, x: 100 };
  const second = { ...first, width: 70 };
  let others = [first];
  const { element, state } = setup({ snap: (frame, ctx) => snapToFrames(others)(frame, ctx) });
  pointer(element, 'down', 0, 0);
  pointer(element, 'move', 89, 300);
  await nextFrame();
  const { guides } = state();
  expect(guides[0]?.frames?.[0]).toBe(first);
  others = [{ ...first }];
  pointer(element, 'move', 91, 300);
  await nextFrame();
  expect(state().guides).toBe(guides);
  others = [second];
  pointer(element, 'move', 89, 300);
  await nextFrame();
  expect(state().guides[0]?.frames?.[0]).toBe(second);
  pointer(element, 'up', 89, 300);
});
