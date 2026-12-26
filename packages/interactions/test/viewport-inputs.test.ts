import { describe, expect, it, vi } from 'vitest';
import { isOnPannedCanvas } from '../src/edgePan';
import { key, pointer } from './helpers';
import { setup } from './viewportSetup';

const finger = (pointerId: number, isPrimary = pointerId === 1) => ({
  pointerId,
  pointerType: 'touch',
  isPrimary,
  buttons: 1,
});

const frames = (count: number) => {
  for (let i = 0; i < count; i += 1) vi.advanceTimersToNextFrame();
};

const box = (x: number, y: number, width: number, height: number) => ({
  x,
  y,
  width,
  height,
  rotation: 0,
});

describe('the viewport itself', () => {
  it('keeps its bounds in the visible part of a surface that scrolls', () => {
    const { element, wheel, state } = setup({ bounds: box(0, 0, 1000, 600) });
    Object.assign(element, { scrollLeft: 30 });
    wheel({ deltaX: 500 });
    expect(state.viewport.pan).toEqual({ x: -200 + 30, y: 0 });
    wheel({ deltaX: -500 });
    expect(state.viewport.pan).toEqual({ x: 30, y: 0 });
  });

  it('forgets a change that the app did not take when it is cancelled', () => {
    const { controller, options, wheel } = setup();
    const onChange = vi.fn();
    options.onChange = onChange;
    wheel({ deltaY: 10 });
    controller.cancel();
    wheel({ deltaY: 10 });
    expect(onChange.mock.calls.map(([{ pan }]) => pan.y)).toEqual([-10, -10]);
  });

  it('leaves an animation for the next one', () => {
    const { controller, state } = setup();
    controller.zoomTo(3, undefined, { duration: 200 });
    frames(4);
    controller.zoomTo(0.5, undefined, { duration: 200 });
    frames(30);
    expect(state.viewport.zoom).toBe(0.5);
  });
});

it('zooms with a trackpad gesture from the zoom it had', () => {
  const { element, state } = setup();
  state.viewport = { zoom: 2 };
  for (const [type, scale] of [
    ['gesturestart', 1],
    ['gesturechange', 1.5],
  ] as const) {
    const event = new Event(type, { bubbles: true, cancelable: true });
    element.dispatchEvent(Object.assign(event, { scale, clientX: 300, clientY: 200 }));
  }
  expect(state.viewport.zoom).toBe(3);
});

describe('two fingers', () => {
  const spread = (element: Element) => {
    pointer(element, 'down', 300, 300, finger(1));
    pointer(element, 'down', 400, 300, finger(2));
    pointer(element, 'move', 500, 300, finger(2));
  };

  it('zoom at once when both land before any of them pans', () => {
    const { element, state, contentAt } = setup({ panOnDrag: true });
    pointer(element, 'down', 300, 300, finger(1));
    pointer(element, 'down', 400, 300, finger(2));
    const [first, second] = [contentAt(300, 300), contentAt(400, 300)];
    pointer(element, 'move', 260, 340, finger(1));
    pointer(element, 'move', 460, 340, finger(2));
    pointer(element, 'move', 250, 340, finger(1));
    expect(contentAt(250, 340).x).toBeCloseTo(first.x);
    expect(contentAt(460, 340).x).toBeCloseTo(second.x);
    expect(state.panState).toBe('panning');
  });

  it('stop an animation that started after they landed, also before they spread', () => {
    const { element, controller, state } = setup();
    pointer(element, 'down', 300, 300, finger(1));
    pointer(element, 'down', 400, 300, finger(2));
    controller.zoomTo(3, undefined, { duration: 200 });
    pointer(element, 'move', 300, 300, finger(1));
    frames(20);
    expect(state.viewport).toEqual({});
  });

  it('are not one finger and another whose release got lost', () => {
    const { element, state } = setup();
    pointer(element, 'down', 300, 300, finger(1));
    pointer(element, 'down', 500, 300, finger(7, true));
    pointer(element, 'move', 600, 300, finger(7, true));
    expect(state).toEqual({ panState: 'idle', viewport: {} });
  });

  it('hide their moves from the content', () => {
    const { element } = setup();
    const onMove = vi.fn();
    element.addEventListener('pointermove', onMove);
    spread(element);
    expect(onMove).not.toHaveBeenCalled();
    pointer(element, 'up', 500, 300, finger(2));
    pointer(element, 'move', 310, 300, finger(1));
    expect(onMove).toHaveBeenCalledOnce();
  });

  it('do not zoom the page too', () => {
    const touch = (element: Element, fingers: number) => {
      const event = new Event('touchstart', { bubbles: true, cancelable: true });
      element.dispatchEvent(Object.assign(event, { touches: Array(fingers).fill({}) }));
      return event.defaultPrevented;
    };
    const { element } = setup();
    expect(touch(element, 1)).toBe(false);
    expect(touch(element, 2)).toBe(true);
    const ignored = element.appendChild(document.createElement('div'));
    ignored.toggleAttribute('data-frameable-ignore');
    expect(touch(ignored, 2)).toBe(false);
    expect(touch(setup({ touch: false }).element, 2)).toBe(false);
  });

  it('are forgotten when the window loses the focus, one by one or both', () => {
    const { element, state } = setup();
    pointer(element, 'down', 300, 300, finger(1));
    window.dispatchEvent(new Event('blur'));
    pointer(element, 'down', 400, 300, finger(2));
    pointer(element, 'move', 500, 300, finger(2));
    expect(state).toEqual({ panState: 'idle', viewport: {} });
    pointer(element, 'up', 500, 300, finger(2));
    spread(element);
    expect(state.panState).toBe('panning');
    window.dispatchEvent(new Event('blur'));
    expect(state.panState).toBe('idle');
    const { viewport } = state;
    pointer(element, 'move', 700, 300, finger(2));
    expect(state.viewport).toBe(viewport);
  });

  it('keep the hand tool from a third one', () => {
    const { element, state } = setup({ panOnDrag: true });
    spread(element);
    const { viewport } = state;
    pointer(element, 'down', 350, 350, finger(3));
    pointer(element, 'move', 450, 450, finger(3));
    expect(state).toEqual({ panState: 'panning', viewport });
  });
});

describe('a pan', () => {
  it('captures its pointer and lets go of it when it is cancelled', () => {
    const { element, controller, state } = setup();
    pointer(element, 'down', 300, 300, { button: 1 });
    expect(element.setPointerCapture).toHaveBeenCalledExactlyOnceWith(1);
    expect(state.panState).toBe('panning');
    controller.cancel();
    expect(element.releasePointerCapture).toHaveBeenCalledExactlyOnceWith(1);
    expect(state.panState).toBe('idle');
    pointer(element, 'move', 400, 300);
    expect(state.viewport).toEqual({});
  });

  it('captures nothing for a press that stays a click', () => {
    const { element } = setup({ panOnDrag: true });
    pointer(element, 'down', 300, 300);
    pointer(element, 'move', 301, 300, { buttons: 1 });
    pointer(element, 'up', 301, 300);
    expect(element.setPointerCapture).not.toHaveBeenCalled();
    expect(element.releasePointerCapture).not.toHaveBeenCalled();
  });
});

it('leaves the edges of its surface alone once it is disconnected', () => {
  const { element, controller } = setup();
  expect(isOnPannedCanvas(element)).toBe(true);
  controller.disconnect();
  expect(isOnPannedCanvas(element)).toBe(false);
});

it('takes the keys only from the canvas, also after it was cancelled', () => {
  const { element, controller, state } = setup();
  controller.cancel();
  element.tabIndex = 0;
  key(document.body, 'ArrowRight');
  expect(state.viewport).toEqual({});
  key(element, 'ArrowRight');
  expect(state.viewport.pan).toEqual({ x: -40, y: 0 });
});
