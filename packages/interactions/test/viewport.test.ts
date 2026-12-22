import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Frame, Viewport } from 'frameable-core';
import { fromViewport, screenToSurface } from 'frameable-core';
import {
  createFrameController,
  createSelectionController,
  createSurface,
  createViewportController,
} from '../src';
import type { PanState, ViewportOptions } from '../src';
import { elementWith, pointer, start } from './helpers';

const SURFACE = { left: 100, top: 50, width: 800, height: 600 };

const cleanups: (() => void)[] = [];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  Object.assign(window, { innerWidth: 1200, innerHeight: 900 });
});

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  document.body.replaceChildren();
  vi.useRealTimers();
});

function setup(overrides: Partial<ViewportOptions> = {}) {
  const element = elementWith({});
  document.body.append(element);
  const scale = { value: 1 };
  element.getBoundingClientRect = () => {
    const width = SURFACE.width * scale.value;
    const height = SURFACE.height * scale.value;
    const { left, top } = SURFACE;
    return { left, top, width, height, right: left + width, bottom: top + height } as DOMRect;
  };
  for (const [name, value] of Object.entries({
    offsetWidth: SURFACE.width,
    offsetHeight: SURFACE.height,
    clientWidth: SURFACE.width,
    clientHeight: SURFACE.height,
  }))
    Object.defineProperty(element, name, { value });

  const state: { viewport: Viewport; panState: PanState } = { viewport: {}, panState: 'idle' };
  const surface = createSurface({ element: () => element, viewport: () => state.viewport });
  const onChange = vi.fn<ViewportOptions['onChange']>(next => {
    state.viewport = next;
    surface.invalidate();
  });
  const options: ViewportOptions = { viewport: state.viewport, onChange, ...overrides };
  const controller = createViewportController({
    options: () => ({ ...options, viewport: state.viewport }),
    surface: () => surface,
    setState: next => {
      state.panState = next;
    },
  });
  controller.connect();
  cleanups.push(controller.disconnect);

  const wheel = (init: WheelEventInit, target: Element = element) => {
    const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
  };
  const contentAt = (x: number, y: number) =>
    screenToSurface(
      { x: (x - SURFACE.left) / scale.value, y: (y - SURFACE.top) / scale.value },
      fromViewport(state.viewport)
    );
  return { element, surface, state, options, controller, onChange, scale, wheel, contentAt };
}

function press(type: 'keydown' | 'keyup', target: Element = document.body): KeyboardEvent {
  const event = new KeyboardEvent(type, { key: ' ', bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

function child(parent: Element, tag: string, attributes: Record<string, string> = {}) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  parent.append(node);
  return node;
}

describe('wheel', () => {
  it('pans by the distance on screen, also inside a scaled parent', () => {
    const { state, scale, wheel } = setup();
    expect(wheel({ deltaX: 30, deltaY: 20 }).defaultPrevented).toBe(true);
    expect(state.viewport).toEqual({ zoom: 1, pan: { x: -30, y: -20 } });
    scale.value = 0.5;
    wheel({ deltaX: 10, deltaY: 0 });
    expect(state.viewport.pan).toEqual({ x: -50, y: -20 });
  });

  it('pans sideways with shift and reads line units', () => {
    const { state, wheel } = setup();
    wheel({ deltaY: 10, shiftKey: true });
    expect(state.viewport.pan).toEqual({ x: -10, y: 0 });
    wheel({ deltaY: 3, deltaMode: WheelEvent.DOM_DELTA_LINE });
    expect(state.viewport.pan).toEqual({ x: -10, y: -48 });
  });

  it.each(['ctrlKey', 'metaKey'])('zooms around the pointer with %s', modifier => {
    const { state, wheel, contentAt } = setup();
    wheel({ deltaX: 40, deltaY: 25 });
    const before = contentAt(420, 260);
    wheel({ deltaY: -10, clientX: 420, clientY: 260, [modifier]: true });
    expect(state.viewport.zoom).toBeCloseTo(Math.exp(0.1));
    const after = contentAt(420, 260);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it('limits one notch of a mouse wheel and the total zoom', () => {
    const { state, wheel } = setup({ minZoom: 0.5, maxZoom: 2 });
    wheel({ deltaY: -120, ctrlKey: true });
    expect(state.viewport.zoom).toBeCloseTo(Math.exp(0.2));
    for (let i = 0; i < 10; i += 1) wheel({ deltaY: -120, ctrlKey: true });
    expect(state.viewport.zoom).toBe(2);
    for (let i = 0; i < 20; i += 1) wheel({ deltaY: 120, ctrlKey: true });
    expect(state.viewport.zoom).toBe(0.5);
  });

  it('leaves the wheel alone when disabled, handled or over ignored content', () => {
    const { element, options, onChange, wheel } = setup();
    const ignored = child(element, 'div', { 'data-frameable-ignore': '' });
    expect(wheel({ deltaY: 10 }, ignored).defaultPrevented).toBe(false);
    ignored.addEventListener('wheel', event => event.preventDefault(), { once: true });
    wheel({ deltaY: 10, ctrlKey: true }, ignored);
    options.disabled = true;
    expect(wheel({ deltaY: 10 }).defaultPrevented).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
    options.disabled = false;
    wheel({ deltaY: 10, ctrlKey: true }, ignored);
    expect(onChange).toHaveBeenCalledOnce();
  });

  it('adds up events that arrive before the app renders', () => {
    const { controller, options, state, wheel } = setup();
    const received: Required<Viewport>[] = [];
    options.onChange = next => received.push(next);
    wheel({ deltaY: 10 });
    wheel({ deltaY: 10 });
    expect(received.at(-1)?.pan).toEqual({ x: 0, y: -20 });
    vi.advanceTimersToNextFrame();
    wheel({ deltaY: 10 });
    expect(received.at(-1)?.pan).toEqual({ x: 0, y: -10 });
    state.viewport = { zoom: 2 };
    controller.zoomTo(3);
    expect(received.at(-1)?.zoom).toBe(3);
  });
});

it('zooms with the trackpad gesture of Safari', () => {
  const { element, state, contentAt } = setup();
  const gesture = (type: string, scale: number) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    element.dispatchEvent(Object.assign(event, { scale, clientX: 300, clientY: 200 }));
    return event;
  };
  const before = contentAt(300, 200);
  expect(gesture('gesturestart', 1).defaultPrevented).toBe(true);
  gesture('gesturechange', 1.5);
  expect(gesture('gesturechange', 2).defaultPrevented).toBe(true);
  expect(state.viewport.zoom).toBe(2);
  expect(contentAt(300, 200)).toEqual(before);
});

describe('panning with the pointer', () => {
  it('drags the canvas with the middle button and hides the pointer from the content', () => {
    const { element, state } = setup();
    const inner = child(element, 'div');
    const seen = vi.fn<(event: Event) => void>();
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'mousedown'])
      inner.addEventListener(type, seen);
    pointer(inner, 'down', 300, 300, { button: 1 });
    expect(state.panState).toBe('panning');
    const mouse = new MouseEvent('mousedown', { button: 1, bubbles: true, cancelable: true });
    inner.dispatchEvent(mouse);
    expect(mouse.defaultPrevented).toBe(true);
    pointer(inner, 'move', 340, 280);
    pointer(inner, 'move', 900, 900, { pointerId: 2 });
    expect(state.viewport).toEqual({ zoom: 1, pan: { x: 40, y: -20 } });
    pointer(inner, 'up', 340, 280);
    expect(state.panState).toBe('idle');
    expect(seen.mock.calls.map(([{ type }]) => type)).toEqual(['pointermove']);
    pointer(inner, 'move', 0, 0);
    expect(state.viewport.pan).toEqual({ x: 40, y: -20 });
  });

  it('keeps the grabbed content under the pointer while the zoom changes', () => {
    const { element, wheel, contentAt } = setup();
    const grabbed = contentAt(300, 300);
    pointer(element, 'down', 300, 300, { button: 1 });
    wheel({ deltaY: -10, ctrlKey: true, clientX: 500, clientY: 500 });
    pointer(element, 'move', 310, 320);
    const under = contentAt(310, 320);
    expect(under.x).toBeCloseTo(grabbed.x);
    expect(under.y).toBeCloseTo(grabbed.y);
  });

  it('drags with space and the main button', () => {
    const { element, state } = setup();
    pointer(element, 'down', 300, 300);
    expect(state.panState).toBe('idle');
    pointer(element, 'up', 300, 300);
    press('keydown');
    expect(state.panState).toBe('ready');
    pointer(element, 'down', 300, 300);
    press('keyup');
    expect(state.panState).toBe('panning');
    pointer(element, 'move', 310, 300);
    pointer(element, 'up', 310, 300);
    expect(state).toEqual({ panState: 'idle', viewport: { zoom: 1, pan: { x: 10, y: 0 } } });
  });

  it('ignores presses outside the surface and while disabled', () => {
    const { element, state, options } = setup();
    pointer(document.body, 'down', 300, 300, { button: 1 });
    expect(state.panState).toBe('idle');
    options.disabled = true;
    press('keydown');
    pointer(element, 'down', 300, 300, { button: 1 });
    expect(state.panState).toBe('idle');
  });

  it('stops when the window loses focus', () => {
    const { element, state } = setup();
    press('keydown');
    pointer(element, 'down', 300, 300);
    window.dispatchEvent(new Event('blur'));
    expect(state.panState).toBe('idle');
    pointer(element, 'move', 400, 400);
    expect(state.viewport).toEqual({});
  });
});

describe('the space key', () => {
  it('stays a character in text fields', () => {
    const { element, state } = setup();
    for (const field of [child(element, 'input'), child(document.body, 'textarea')])
      expect(press('keydown', field).defaultPrevented).toBe(false);
    expect(state.panState).toBe('idle');
  });

  it('does not scroll the page from inside the surface', () => {
    const { element } = setup();
    expect(press('keydown', child(element, 'div')).defaultPrevented).toBe(true);
    expect(press('keydown').defaultPrevented).toBe(false);
  });

  it('still presses a focused control unless it was used to pan', () => {
    const { element, state } = setup();
    const checkbox = child(document.body, 'input', { type: 'checkbox' });
    expect(press('keydown', checkbox).defaultPrevented).toBe(false);
    expect(press('keyup', checkbox).defaultPrevented).toBe(false);
    press('keydown', checkbox);
    expect(state.panState).toBe('ready');
    pointer(element, 'down', 300, 300);
    pointer(element, 'up', 300, 300);
    expect(press('keyup', checkbox).defaultPrevented).toBe(true);
  });
});

describe('zoomTo and fit', () => {
  it('zooms around the center of the surface or a point', () => {
    const { controller, state, contentAt } = setup();
    const middle = contentAt(500, 350);
    controller.zoomTo(2);
    expect(state.viewport.zoom).toBe(2);
    expect(contentAt(500, 350)).toEqual(middle);
    const corner = contentAt(100, 50);
    controller.zoomTo(100, { x: 100, y: 50 });
    expect(state.viewport.zoom).toBe(8);
    expect(contentAt(100, 50)).toEqual(corner);
  });

  it('fits frames inside the visible part of the surface', () => {
    const { controller, element, state, onChange } = setup();
    controller.fit({ x: 0, y: 0, width: 200, height: 100, rotation: 0 }, { padding: 100 });
    expect(state.viewport).toEqual({ zoom: 3, pan: { x: 100, y: 150 } });
    element.scrollLeft = 25;
    controller.fit([{ x: 0, y: 0, width: 200, height: 100, rotation: 0 }], { maxZoom: 1 });
    expect(state.viewport).toEqual({ zoom: 1, pan: { x: 325, y: 250 } });
    controller.fit([]);
    expect(onChange).toHaveBeenCalledTimes(2);
  });
});

describe('panning at the edges', () => {
  function dragging(overrides: Partial<ViewportOptions> = {}, rotates = false) {
    const context = setup(overrides);
    let frame = start;
    const controller = createFrameController({
      options: () => ({
        frame,
        onChange: next => {
          frame = next;
        },
      }),
      surface: () => context.surface,
      setState: () => undefined,
    });
    const layer = elementWith({
      pointerdown: event => controller.pointerDown(rotates ? 'rotate' : 'move', event),
      pointermove: controller.pointerMove,
      pointerup: controller.pointerUp,
    });
    context.element.append(layer);
    cleanups.push(controller.cancel);
    return { ...context, layer, frame: () => frame };
  }
  const frames = (count: number) => {
    for (let i = 0; i < count; i += 1) vi.advanceTimersToNextFrame();
  };

  it('moves the canvas while a frame is held at an edge and keeps it under the pointer', () => {
    const { layer, state, frame, contentAt } = dragging();
    pointer(layer, 'down', 300, 300);
    const grabbed = contentAt(300, 300);
    pointer(layer, 'move', 500, 400);
    frames(3);
    expect(state.viewport).toEqual({});
    pointer(layer, 'move', 899, 400);
    frames(10);
    const reached = state.viewport.pan?.x ?? 0;
    expect(reached).toBeLessThan(-50);
    expect(state.viewport.pan?.y).toBe(0);
    pointer(layer, 'up', 899, 400);
    const under = contentAt(899, 400);
    expect(frame().x - start.x).toBeCloseTo(under.x - grabbed.x);
    frames(5);
    expect(state.viewport.pan?.x).toBe(reached);
  });

  it('is faster closer to the edge', () => {
    const panned = [865, 880, 1100].map(x => {
      const { layer, state } = dragging();
      pointer(layer, 'down', 300, 300);
      pointer(layer, 'move', x, 300);
      frames(6);
      pointer(layer, 'up', x, 300);
      return Math.abs(state.viewport.pan?.x ?? 0);
    });
    expect(panned[0]).toBeGreaterThan(0);
    expect(panned[1]).toBeGreaterThan(panned[0] ?? 0);
    expect(panned[2]).toBeGreaterThan(panned[1] ?? 0);
  });

  it('waits until a drag that starts next to an edge moves closer to it', () => {
    const { layer, state } = dragging();
    pointer(layer, 'down', 110, 300);
    pointer(layer, 'move', 115, 310);
    frames(5);
    expect(state.viewport).toEqual({});
    pointer(layer, 'move', 101, 310);
    frames(5);
    expect(state.viewport.pan?.x).toBeGreaterThan(0);
  });

  it.each<[string, Partial<ViewportOptions>, boolean]>([
    ['autoPan is off', { autoPan: false }, false],
    ['the viewport is disabled', { disabled: true }, false],
    ['the frame rotates', {}, true],
  ])('stays put when %s', (_, overrides, rotates) => {
    const { layer, state } = dragging(overrides, rotates);
    pointer(layer, 'down', 300, 300);
    pointer(layer, 'move', 899, 300);
    frames(5);
    expect(state.viewport).toEqual({});
  });

  it('stops when the viewport disconnects', () => {
    const { layer, state, controller } = dragging();
    pointer(layer, 'down', 300, 300);
    pointer(layer, 'move', 899, 300);
    frames(4);
    controller.disconnect();
    const { pan } = state.viewport;
    frames(4);
    expect(state.viewport.pan).toEqual(pan);
  });

  it('extends a marquee past the edge', () => {
    const { element, surface, state } = setup({ autoPan: { margin: 100, speed: 2000 } });
    const far: Frame = { x: 900, y: 100, width: 50, height: 50, rotation: 0 };
    let selected: string[] = [];
    const controller = createSelectionController({
      options: () => ({
        items: [{ id: 'far', frame: far }],
        selected,
        getFrame: item => item.frame,
        onChange: ids => {
          selected = ids;
        },
      }),
      surface: () => surface,
      setState: () => undefined,
    });
    element.addEventListener('pointerdown', controller.pointerDown);
    element.addEventListener('pointermove', controller.pointerMove);
    element.addEventListener('pointerup', controller.pointerUp);
    pointer(element, 'down', 400, 100);
    pointer(element, 'move', 899, 300);
    frames(2);
    expect(selected).toEqual([]);
    frames(12);
    expect(state.viewport.pan?.x).toBeLessThan(-150);
    expect(selected).toEqual(['far']);
    pointer(element, 'up', 899, 300);
    const { pan } = state.viewport;
    frames(5);
    expect(state.viewport.pan).toEqual(pan);
    expect(selected).toEqual(['far']);
  });
});

it('follows the surface element and lets go of the old one', () => {
  const { element, controller, state, wheel } = setup();
  controller.connect();
  controller.disconnect();
  expect(wheel({ deltaY: 10 }).defaultPrevented).toBe(false);
  pointer(element, 'down', 300, 300, { button: 1 });
  expect(state).toEqual({ panState: 'idle', viewport: {} });
});
