import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Frame, SortableList, Viewport } from 'frameable-core';
import {
  IDLE_FRAME,
  createFrameController,
  createSelectionController,
  createSortableController,
  createSurface,
  createViewportController,
  screenSurface,
  touchStyle,
} from '../src';
import type { FrameOptions } from '../src';
import { elementWith, phasesOf, pointer, start, transactionSpy } from './helpers';

const DELAY = 200;
const finger = { pointerType: 'touch', isPrimary: true, buttons: 1 };

const cleanups: (() => void)[] = [];

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  vi.runOnlyPendingTimers();
  document.body.replaceChildren();
  vi.useRealTimers();
});

const dispatch = (target: EventTarget, type: string) => {
  const event = new Event(type, { bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event.defaultPrevented;
};

function heldFrame(overrides: Partial<FrameOptions> = {}) {
  const state = { frame: start, live: IDLE_FRAME };
  const onTransaction = transactionSpy();
  const options: FrameOptions = {
    frame: start,
    pressDelay: DELAY,
    onTransaction,
    onChange: next => {
      state.frame = next;
    },
    ...overrides,
  };
  const controller = createFrameController({
    options: () => ({ ...options, frame: state.frame }),
    surface: () => screenSurface,
    setState: next => {
      state.live = next;
    },
  });
  const element = elementWith({
    pointerdown: event => controller.pointerDown('move', event),
    pointermove: controller.pointerMove,
    pointerup: controller.pointerUp,
    pointercancel: controller.pointerCancel,
  });
  element.tabIndex = 0;
  document.body.append(element);
  cleanups.push(controller.cancel);
  return { state, options, onTransaction, controller, element };
}

describe('pressDelay on a frame', () => {
  it('starts when the finger has rested, before it moves', () => {
    const { state, element, onTransaction } = heldFrame();
    pointer(element, 'down', 50, 50, finger);
    vi.advanceTimersByTime(DELAY - 1);
    expect(onTransaction).not.toHaveBeenCalled();
    expect(document.activeElement).not.toBe(element);
    vi.advanceTimersByTime(1);
    expect(phasesOf(onTransaction)).toEqual(['start']);
    expect(state.live.transaction?.kind).toBe('move');
    expect(document.activeElement).toBe(element);
    pointer(element, 'move', 51, 50, finger);
    vi.advanceTimersToNextFrame();
    expect(state.frame.x).toBe(start.x + 1);
    pointer(element, 'move', 80, 60, finger);
    pointer(element, 'up', 80, 60, finger);
    expect(state.frame).toEqual({ ...start, x: start.x + 30, y: start.y + 10 });
    expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'end']);
  });

  it('follows the finger from where it rested, not from where it landed', () => {
    const { state, element } = heldFrame();
    pointer(element, 'down', 50, 50, finger);
    pointer(element, 'move', 53, 54, finger);
    vi.advanceTimersByTime(DELAY);
    pointer(element, 'move', 63, 54, finger);
    pointer(element, 'up', 63, 54, finger);
    expect(state.frame).toEqual({ ...start, x: start.x + 10 });
  });

  it.each<[string, (element: HTMLElement, controller: { cancel: () => void }) => void]>([
    ['the finger moves away', element => pointer(element, 'move', 56, 50, finger)],
    ['it is a tap', element => pointer(element, 'up', 50, 50, finger)],
    ['the browser scrolls', element => pointer(element, 'cancel', 50, 50, finger)],
    ['it is cancelled from code', (_, { cancel }) => cancel()],
  ])('leaves the press to the page when %s', (_, interrupt) => {
    const { state, controller, element, onTransaction } = heldFrame();
    const pressed = pointer(element, 'down', 50, 50, finger);
    expect(pressed.defaultPrevented).toBe(false);
    interrupt(element, controller);
    expect(dispatch(element, 'touchmove')).toBe(false);
    expect(dispatch(element, 'contextmenu')).toBe(false);
    vi.advanceTimersByTime(2 * DELAY);
    pointer(element, 'move', 90, 90, finger);
    pointer(element, 'up', 90, 90, finger);
    expect(onTransaction).not.toHaveBeenCalled();
    expect(state.frame).toBe(start);
  });

  it('keeps the page still from the hold to the release', () => {
    const { element } = heldFrame();
    pointer(element, 'down', 50, 50, finger);
    expect(dispatch(element, 'touchmove')).toBe(false);
    expect(dispatch(element, 'contextmenu')).toBe(true);
    vi.advanceTimersByTime(DELAY);
    expect(dispatch(element, 'touchmove')).toBe(true);
    pointer(element, 'up', 50, 50, finger);
    expect(dispatch(element, 'touchend')).toBe(true);
    vi.advanceTimersByTime(1);
    expect(dispatch(element, 'touchmove')).toBe(false);
    expect(dispatch(element, 'touchend')).toBe(false);
  });

  it('keeps the page still when the element leaves the document', () => {
    const { element } = heldFrame();
    const label = document.createElement('span');
    element.append(label);
    pointer(label, 'down', 50, 50, finger);
    vi.advanceTimersByTime(DELAY);
    element.remove();
    expect(dispatch(label, 'touchmove')).toBe(true);
    pointer(document.body, 'up', 50, 50, finger);
    vi.advanceTimersByTime(1);
    expect(dispatch(label, 'touchmove')).toBe(false);
  });

  it('lets the page move again when no finger is left, even if the release got lost', () => {
    const { element } = heldFrame();
    const touchEnd = (touches: number) => {
      const event = new Event('touchend', { bubbles: true, cancelable: true });
      element.dispatchEvent(Object.assign(event, { touches: Array(touches) }));
      vi.advanceTimersByTime(1);
    };
    pointer(element, 'down', 50, 50, finger);
    vi.advanceTimersByTime(DELAY);
    touchEnd(1);
    expect(dispatch(element, 'touchmove')).toBe(true);
    touchEnd(0);
    expect(dispatch(element, 'touchmove')).toBe(false);
  });

  it('changes nothing when the finger lifts without moving, even next to a snap target', () => {
    const onChange = vi.fn();
    const { element, onTransaction } = heldFrame({
      onChange,
      snap: frame => ({ frame: { ...frame, x: 12 }, guides: [] }),
    });
    pointer(element, 'down', 50, 50, finger);
    vi.advanceTimersByTime(DELAY);
    pointer(element, 'up', 50, 50, finger);
    expect(phasesOf(onTransaction)).toEqual(['start', 'end']);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('does not make the mouse or the handles wait', () => {
    const { state, controller, element } = heldFrame();
    const mouse = { pointerType: 'mouse', buttons: 1 };
    expect(pointer(element, 'down', 50, 50, mouse).defaultPrevented).toBe(true);
    pointer(element, 'move', 60, 50, mouse);
    pointer(element, 'up', 60, 50, mouse);
    expect(state.frame.x).toBe(start.x + 10);
    const handle = elementWith({
      pointerdown: event => controller.pointerDown('resize', event, 'e'),
      pointermove: controller.pointerMove,
      pointerup: controller.pointerUp,
    });
    document.body.append(handle);
    pointer(handle, 'down', 50, 50, finger);
    pointer(handle, 'move', 70, 50, finger);
    pointer(handle, 'up', 70, 50, finger);
    expect(state.frame.width).toBe(start.width + 20);
  });

  it('does not start again for a second finger', () => {
    const { state, element, onTransaction } = heldFrame();
    pointer(element, 'down', 50, 50, finger);
    vi.advanceTimersByTime(DELAY / 2);
    pointer(element, 'down', 90, 50, { ...finger, pointerId: 2, isPrimary: false });
    vi.advanceTimersByTime(DELAY / 2);
    expect(phasesOf(onTransaction)).toEqual(['start']);
    pointer(element, 'move', 60, 50, finger);
    pointer(element, 'up', 60, 50, finger);
    expect(state.frame.x).toBe(start.x + 10);
  });

  it('forgets a finger that got lost when the next one lands', () => {
    const { state, element, onTransaction } = heldFrame();
    pointer(element, 'down', 50, 50, finger);
    vi.advanceTimersByTime(DELAY / 2);
    pointer(element, 'down', 20, 20, { ...finger, pointerId: 3 });
    vi.advanceTimersByTime(DELAY / 2);
    expect(onTransaction).not.toHaveBeenCalled();
    vi.advanceTimersByTime(DELAY / 2);
    expect(phasesOf(onTransaction)).toEqual(['start']);
    pointer(element, 'move', 30, 20, { ...finger, pointerId: 3 });
    pointer(element, 'up', 30, 20, { ...finger, pointerId: 3 });
    expect(state.frame.x).toBe(start.x + 10);
  });

  it('gives the frame the touch style that goes with it', () => {
    expect(touchStyle({})).toEqual({ touchAction: 'none' });
    expect(touchStyle({ disabled: true, pressDelay: DELAY })).toEqual({});
    expect(touchStyle({ pressDelay: DELAY })).toEqual({
      userSelect: 'none',
      WebkitUserSelect: 'none',
      WebkitTouchCallout: 'none',
    });
  });
});

function pannedCanvas(content: HTMLElement) {
  const canvas = elementWith({});
  canvas.append(content);
  document.body.append(canvas);
  let viewport: Viewport = {};
  const surface = createSurface({ element: () => canvas, viewport: () => viewport });
  const controller = createViewportController({
    options: () => ({
      viewport,
      panOnDrag: 'background',
      onChange: next => {
        viewport = next;
      },
    }),
    surface: () => surface,
    setState: () => undefined,
  });
  controller.connect();
  cleanups.push(controller.disconnect);
  return { canvas, viewport: () => viewport };
}

it('frees the page when a held finger ends up panning the canvas', () => {
  const { element } = heldFrame();
  const { canvas } = pannedCanvas(element);
  const second = { ...finger, pointerId: 2, isPrimary: false };
  pointer(element, 'down', 50, 50, finger);
  vi.advanceTimersByTime(DELAY);
  pointer(canvas, 'down', 150, 50, second);
  pointer(canvas, 'move', 180, 50, second);
  pointer(canvas, 'up', 180, 50, second);
  expect(dispatch(document.body, 'touchmove')).toBe(true);
  pointer(element, 'up', 50, 50, finger);
  vi.advanceTimersByTime(1);
  expect(dispatch(document.body, 'touchmove')).toBe(false);
  expect(dispatch(document.body, 'contextmenu')).toBe(false);
});

it('a hold is not a click for the selection, and a tap is', () => {
  const { element } = heldFrame();
  let selected = ['a', 'b'];
  const selection = createSelectionController({
    options: () => ({
      items: [{ id: 'a' }, { id: 'b' }],
      selected,
      getFrame: () => start,
      onChange: ids => {
        selected = ids;
      },
    }),
    surface: () => screenSurface,
    setState: () => undefined,
  });
  element.addEventListener('pointerdown', event => selection.itemPointerDownCapture('a', event), {
    capture: true,
  });
  cleanups.push(selection.cancel);
  pointer(element, 'down', 50, 50, finger);
  vi.advanceTimersByTime(DELAY);
  pointer(element, 'up', 50, 50, finger);
  vi.advanceTimersByTime(1);
  expect(selected).toEqual(['a', 'b']);
  pointer(element, 'down', 50, 50, finger);
  pointer(element, 'up', 50, 50, finger);
  vi.advanceTimersByTime(1);
  expect(selected).toEqual(['a']);
});

it('a swipe over a waiting frame pans the canvas, and a hold moves the frame', () => {
  const { state, element } = heldFrame();
  const { viewport } = pannedCanvas(element);

  pointer(element, 'down', 50, 50, finger);
  pointer(element, 'move', 54, 50, finger);
  expect(viewport()).toEqual({});
  pointer(element, 'move', 70, 50, finger);
  vi.advanceTimersByTime(DELAY);
  pointer(element, 'move', 90, 60, finger);
  pointer(element, 'up', 90, 60, finger);
  expect(viewport()).toEqual({ zoom: 1, pan: { x: 40, y: 10 } });
  expect(state.frame).toBe(start);

  pointer(element, 'down', 50, 50, finger);
  vi.advanceTimersByTime(DELAY);
  pointer(element, 'move', 90, 60, finger);
  pointer(element, 'up', 90, 60, finger);
  expect(viewport()).toEqual({ zoom: 1, pan: { x: 40, y: 10 } });
  expect(state.frame).toEqual({ ...start, x: start.x + 40, y: start.y + 10 });
});

describe('pressDelay on a sortable item', () => {
  type Item = { id: string; frame: Frame };
  const itemAt = (id: string, y: number): Item => ({
    id,
    frame: { x: 0, y, width: 100, height: 20, rotation: 0 },
  });

  function sortable() {
    const [first, third] = [itemAt('a', 0), itemAt('c', 40)];
    let lists: SortableList<Item>[] = [{ id: 'list', items: [first, itemAt('b', 20), third] }];
    const phases: string[] = [];
    const lifted = new Set<string>();
    const controller = createSortableController<Item>({
      options: () => ({
        lists,
        getFrame: item => item.frame,
        pressDelay: DELAY,
        onChange: next => {
          lists = next;
        },
        onTransaction: ({ phase, itemId }) => {
          phases.push(phase);
          lifted.add(itemId);
        },
      }),
      surface: () => screenSurface,
      setState: () => undefined,
    });
    const elementOf = (item: Item) => {
      const node = elementWith({ pointerdown: event => controller.pointerDown(item, event) });
      document.body.append(node);
      return node;
    };
    const [element, last] = [elementOf(first), elementOf(third)];
    cleanups.push(controller.cancel);
    return {
      element,
      last,
      lifted,
      phases,
      order: () => lists.flatMap(({ items }) => items.map(({ id }) => id)).join(''),
    };
  }

  it('forgets the finger when the mouse lifts an item first', () => {
    const { element, last, lifted, phases } = sortable();
    const mouse = { pointerId: 9, pointerType: 'mouse', buttons: 1, isPrimary: true };
    pointer(last, 'down', 50, 50, finger);
    pointer(element, 'down', 50, 10, mouse);
    pointer(element, 'move', 50, 20, mouse);
    vi.advanceTimersByTime(2 * DELAY);
    pointer(element, 'up', 50, 20, mouse);
    expect(phases).toEqual(['start', 'update', 'end']);
    expect([...lifted]).toEqual(['a']);
  });

  it('leaves a swipe to the page', () => {
    const { element, phases, order } = sortable();
    pointer(element, 'down', 50, 10, finger);
    pointer(element, 'move', 50, 30, finger);
    vi.advanceTimersByTime(DELAY);
    pointer(element, 'move', 50, 60, finger);
    pointer(element, 'up', 50, 60, finger);
    expect(phases).toEqual([]);
    expect(order()).toBe('abc');
  });

  it('lifts the item after a hold and drops it where the finger is', () => {
    const { element, phases, order } = sortable();
    pointer(element, 'down', 50, 10, finger);
    vi.advanceTimersByTime(DELAY);
    expect(phases).toEqual(['start']);
    pointer(element, 'move', 50, 60, finger);
    vi.advanceTimersToNextFrame();
    pointer(element, 'up', 50, 60, finger);
    expect(phases).toEqual(['start', 'update', 'end']);
    expect(order()).toBe('bca');
  });
});
