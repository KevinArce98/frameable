import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  createFrameController,
  createSelectionController,
  createSortableController,
  createSurface,
  createViewportController,
  createWarpController,
} from '../src';
import type { PointerInput } from '../src';
import { elementWith, key, pointer, start } from './helpers';

const surface = createSurface({ element: () => null, viewport: () => undefined });
const HELD = { buttons: 1 };

let element: HTMLElement;
const onClick = vi.fn<(event: MouseEvent) => void>();

const click = (target: Element = element) => {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 });
  target.dispatchEvent(event);
  return event;
};
const afterTask = () => new Promise(resolve => setTimeout(resolve));

function place(handlers: Parameters<typeof elementWith>[0]) {
  element = elementWith(handlers);
  element.addEventListener('click', onClick);
  document.body.append(element);
}

function frame() {
  const controller = createFrameController({
    options: () => ({ frame: start, onChange: () => undefined }),
    surface: () => surface,
    setState: () => undefined,
  });
  return {
    pointerdown: (event: PointerInput) => controller.pointerDown('move', event),
    pointermove: controller.pointerMove,
    pointerup: controller.pointerUp,
  };
}

function card() {
  const controller = createSortableController({
    options: () => ({
      lists: [{ id: 'list', items: [{ id: 'a' }] }],
      getFrame: () => start,
      onChange: () => undefined,
    }),
    surface: () => surface,
    setState: () => undefined,
  });
  return { pointerdown: (event: PointerInput) => controller.pointerDown({ id: 'a' }, event) };
}

function corner() {
  const controller = createWarpController({
    options: () => ({ frame: start, onChange: () => undefined }),
    surface: () => surface,
    setState: () => undefined,
  });
  return { pointerdown: (event: PointerInput) => controller.pointerDown('nw', event) };
}

function marquee() {
  const { pointerDown, pointerMove, pointerUp } = createSelectionController({
    options: () => ({
      items: [],
      selected: [],
      getFrame: () => start,
      getId: String,
      onChange: () => undefined,
    }),
    surface: () => surface,
    setState: () => undefined,
  });
  return { pointerdown: pointerDown, pointermove: pointerMove, pointerup: pointerUp };
}

const drag = () => {
  pointer(element, 'down', 0, 0, HELD);
  pointer(element, 'move', 40, 0, HELD);
};

beforeEach(() => {
  onClick.mockClear();
});

afterEach(async () => {
  pointer(element, 'up', 0, 0);
  await afterTask();
  element.remove();
});

it.each([
  ['a frame', frame],
  ['a sortable item', card],
  ['a warp corner', corner],
  ['a marquee', marquee],
])('stops the click that follows a drag of %s, and only that one', async (_, handlers) => {
  place(handlers());
  drag();
  pointer(element, 'up', 40, 0);
  expect(click().defaultPrevented).toBe(true);
  expect(onClick).not.toHaveBeenCalled();
  click();
  expect(onClick).toHaveBeenCalledTimes(1);
});

it('lets the click of a press that never became a drag through', () => {
  place(frame());
  pointer(element, 'down', 0, 0, HELD);
  pointer(element, 'move', 2, 0, HELD);
  pointer(element, 'up', 2, 0);
  expect(click().defaultPrevented).toBe(false);
  expect(onClick).toHaveBeenCalledTimes(1);
});

it('stops the click of a drag that Escape canceled before the release', async () => {
  place(frame());
  drag();
  key(window, 'Escape');
  await afterTask();
  pointer(element, 'up', 40, 0);
  click();
  expect(onClick).not.toHaveBeenCalled();
});

it.each([
  ['the release', () => pointer(element, 'up', 40, 0)],
  ['a release that starts the drag', () => pointer(element, 'up', 80, 0)],
  ['a cancellation', () => pointer(element, 'cancel', 40, 0)],
])('does not hold back a later click when none follows %s', async (_, end) => {
  place(frame());
  pointer(element, 'down', 0, 0, HELD);
  end();
  await afterTask();
  click();
  expect(onClick).toHaveBeenCalledTimes(1);
});

it('lets a click made by code or by the keyboard through during a drag', () => {
  place(frame());
  drag();
  click();
  expect(onClick).toHaveBeenCalledTimes(1);
  pointer(element, 'up', 40, 0);
  click();
  expect(onClick).toHaveBeenCalledTimes(1);
});

it('starts over when a new press comes before the release was seen', () => {
  place(frame());
  drag();
  key(window, 'Escape');
  pointer(document.body, 'down', 0, 0, HELD);
  click();
  expect(onClick).toHaveBeenCalledTimes(1);
});

it('stops the click of a drag that pans the canvas with Space', () => {
  place({});
  const controller = createViewportController({
    options: () => ({ viewport: { zoom: 1, pan: { x: 0, y: 0 } }, onChange: () => undefined }),
    surface: () => ({ ...surface, element: () => element }),
    setState: () => undefined,
  });
  controller.connect();
  key(element, ' ');
  drag();
  pointer(element, 'up', 40, 0);
  click();
  expect(onClick).not.toHaveBeenCalled();
  controller.disconnect();
});
