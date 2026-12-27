import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Frame, Viewport } from 'frameable-core';
import { createFrameController, createSurface, createViewportController } from '../src';
import type { AutoPan } from '../src';
import { elementWith, pointer, start } from './helpers';

type Scrollable = { overflow: string; scrollWidth: number; scrollHeight: number };

const VIEW = { left: 100, top: 100, width: 400, height: 300 };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  Object.assign(window, { innerWidth: 1200, innerHeight: 900 });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

function scrollContainer({ overflow, scrollWidth, scrollHeight }: Scrollable): HTMLElement {
  const element = document.createElement('div');
  element.style.overflow = overflow;
  const { left, top, width, height } = VIEW;
  element.getBoundingClientRect = () =>
    ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;
  const size = { clientWidth: width, clientHeight: height, scrollWidth, scrollHeight };
  for (const [name, value] of Object.entries(size))
    Object.defineProperty(element, name, { value, configurable: true });
  element.scrollTo = ((options: ScrollToOptions) => {
    const { scrollWidth: contentWidth, scrollHeight: contentHeight } = element;
    if (options.left !== undefined)
      element.scrollLeft = Math.min(contentWidth - width, Math.max(0, options.left));
    if (options.top !== undefined)
      element.scrollTop = Math.min(contentHeight - height, Math.max(0, options.top));
    element.dispatchEvent(new Event('scroll'));
  }) as typeof element.scrollTo;
  return element;
}

function setup(container: HTMLElement, autoScroll: AutoPan = true) {
  const canvas = document.createElement('div');
  canvas.getBoundingClientRect = () =>
    ({
      left: VIEW.left - container.scrollLeft,
      top: VIEW.top - container.scrollTop,
      width: 0,
      height: 0,
    }) as DOMRect;
  container.append(canvas);
  document.body.append(container);
  let frame: Frame = start;
  const surface = createSurface({
    element: () => canvas,
    viewport: () => undefined,
    autoScroll: () => autoScroll,
  });
  const controller = createFrameController({
    options: () => ({
      frame,
      onChange: next => {
        frame = next;
      },
    }),
    surface: () => surface,
    setState: () => undefined,
  });
  const layer = elementWith({
    pointerdown: event => controller.pointerDown('move', event),
    pointermove: controller.pointerMove,
    pointerup: controller.pointerUp,
  });
  canvas.append(layer);
  return { layer, frame: () => frame };
}

const frames = (count: number) => {
  for (let i = 0; i < count; i += 1) vi.advanceTimersToNextFrame();
};

describe('dragging near the edge of a scroll container', () => {
  it('scrolls it, keeps the frame under the pointer and stops on release', () => {
    const container = scrollContainer({ overflow: 'auto', scrollWidth: 1000, scrollHeight: 300 });
    const { layer, frame } = setup(container);
    pointer(layer, 'down', 300, 200);
    pointer(layer, 'move', 400, 200);
    frames(4);
    expect(container.scrollLeft).toBe(0);
    pointer(layer, 'move', 495, 200);
    frames(6);
    const { scrollLeft } = container;
    expect(scrollLeft).toBe(6 * 11);
    expect(container.scrollTop).toBe(0);
    pointer(layer, 'up', 495, 200);
    expect(frame().x).toBeCloseTo(start.x + 195 + scrollLeft);
    frames(6);
    expect(container.scrollLeft).toBe(scrollLeft);
  });

  it('moves the frame while it scrolls, before the browser reports the scroll', () => {
    const container = scrollContainer({ overflow: 'auto', scrollWidth: 1000, scrollHeight: 300 });
    const { layer, frame } = setup(container);
    container.scrollTo = (({ left = 0 }: ScrollToOptions) => {
      container.scrollLeft = left;
    }) as typeof container.scrollTo;
    pointer(layer, 'down', 300, 200);
    pointer(layer, 'move', 495, 200);
    frames(4);
    expect(container.scrollLeft).toBeGreaterThan(0);
    expect(frame().x).toBeCloseTo(start.x + 195 + container.scrollLeft);
  });

  it('never scrolls past the content it had when the drag started', () => {
    const container = scrollContainer({ overflow: 'auto', scrollWidth: 420, scrollHeight: 300 });
    const { layer } = setup(container);
    pointer(layer, 'down', 300, 200);
    pointer(layer, 'move', 495, 200);
    Object.defineProperty(container, 'scrollWidth', { value: 5000 });
    frames(40);
    expect(container.scrollLeft).toBe(20);
  });

  it('moves on to the outer container when the inner one has no room left', () => {
    const inner = scrollContainer({ overflow: 'auto', scrollWidth: 410, scrollHeight: 300 });
    const outer = scrollContainer({ overflow: 'scroll', scrollWidth: 900, scrollHeight: 300 });
    const { layer } = setup(inner);
    outer.append(inner);
    document.body.append(outer);
    pointer(layer, 'down', 300, 200);
    pointer(layer, 'move', 495, 200);
    frames(20);
    expect(inner.scrollLeft).toBe(10);
    expect(outer.scrollLeft).toBeGreaterThan(10);
  });

  it('does not scroll the page behind a fixed editor', () => {
    const inner = scrollContainer({ overflow: 'visible', scrollWidth: 400, scrollHeight: 300 });
    const outer = scrollContainer({ overflow: 'scroll', scrollWidth: 900, scrollHeight: 300 });
    const { layer } = setup(inner);
    inner.style.position = 'fixed';
    outer.append(inner);
    document.body.append(outer);
    pointer(layer, 'down', 300, 200);
    pointer(layer, 'move', 495, 200);
    frames(10);
    expect(outer.scrollLeft).toBe(0);
  });

  it('works inside a shadow root', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const container = scrollContainer({ overflow: 'auto', scrollWidth: 1000, scrollHeight: 300 });
    const { layer, frame } = setup(container);
    host.attachShadow({ mode: 'open' }).append(container);
    pointer(layer, 'down', 300, 200);
    pointer(layer, 'move', 400, 200);
    frames(1);
    container.scrollTo({ left: 30 });
    frames(1);
    expect(frame().x).toBe(start.x + 130);
    pointer(layer, 'up', 400, 200);
  });

  it('scrolls from the distance and at the speed that the surface sets', () => {
    const container = scrollContainer({ overflow: 'auto', scrollWidth: 1000, scrollHeight: 300 });
    const { layer } = setup(container, { margin: 100, speed: 1000 });
    pointer(layer, 'down', 300, 200);
    pointer(layer, 'move', 390, 200);
    frames(4);
    expect(container.scrollLeft).toBe(0);
    pointer(layer, 'move', 450, 200);
    frames(5);
    expect(container.scrollLeft).toBe(5 * 8);
  });

  it.each<[string, string, boolean]>([
    ['autoScroll is off', 'auto', false],
    ['the content is clipped', 'hidden', true],
  ])('stays put when %s', (_, overflow, autoScroll) => {
    const container = scrollContainer({ overflow, scrollWidth: 1000, scrollHeight: 1000 });
    const { layer } = setup(container, autoScroll);
    pointer(layer, 'down', 300, 200);
    pointer(layer, 'move', 495, 395);
    frames(10);
    expect([container.scrollLeft, container.scrollTop]).toEqual([0, 0]);
  });
});

describe('a surface inside a canvas that pans', () => {
  function nested(inner: HTMLElement, autoScroll = true) {
    const canvas = scrollContainer({ overflow: 'hidden', scrollWidth: 400, scrollHeight: 300 });
    let viewport: Viewport = {};
    const outer = createSurface({ element: () => canvas, viewport: () => viewport });
    const controller = createViewportController({
      options: () => ({
        viewport,
        onChange: next => {
          viewport = next;
        },
      }),
      surface: () => outer,
      setState: () => undefined,
    });
    controller.connect();
    const { layer } = setup(inner, autoScroll);
    canvas.append(inner);
    document.body.append(canvas);
    pointer(layer, 'down', 300, 200);
    pointer(layer, 'move', 495, 200);
    frames(6);
    pointer(layer, 'up', 495, 200);
    controller.disconnect();
    return { panned: viewport.pan?.x ?? 0, scrolled: inner.scrollLeft };
  }

  it('scrolls first, and pans the canvas when it does not scroll', () => {
    const list = scrollContainer({ overflow: 'auto', scrollWidth: 1000, scrollHeight: 300 });
    expect(nested(list)).toMatchObject({ panned: 0 });
    expect(list.scrollLeft).toBeGreaterThan(20);
    const plain = scrollContainer({ overflow: 'visible', scrollWidth: 400, scrollHeight: 300 });
    const { panned, scrolled } = nested(plain);
    expect(panned).toBeLessThan(-20);
    expect(scrolled).toBe(0);
  });

  it('stays put when its autoScroll is off', () => {
    const plain = scrollContainer({ overflow: 'visible', scrollWidth: 400, scrollHeight: 300 });
    expect(nested(plain, false)).toEqual({ panned: 0, scrolled: 0 });
  });
});
