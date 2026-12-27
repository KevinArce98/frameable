import { afterEach, beforeEach, vi } from 'vitest';
import type { Viewport } from 'frameable-core';
import { fromViewport, screenToSurface } from 'frameable-core';
import { createSurface, createViewportController } from '../src';
import type { PanState, ViewportOptions } from '../src';
import { elementWith } from './helpers';

export const SURFACE = { left: 100, top: 50, width: 800, height: 600 };

export const cleanups: (() => void)[] = [];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  Object.assign(window, { innerWidth: 1200, innerHeight: 900 });
});

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  document.body.replaceChildren();
  vi.useRealTimers();
});

export function setup(overrides: Partial<ViewportOptions> = {}) {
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
