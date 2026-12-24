import { vi } from 'vitest';
import type { Frame, Transaction } from 'frameable-core';
import type { KeyInput, PointerInput } from '../src';

export const start: Frame = { x: 10, y: 10, width: 100, height: 50, rotation: 0 };

type PointerHandlers = Partial<
  Record<
    'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel',
    (event: PointerInput) => void
  >
> & { keydown?: (event: KeyInput) => void };

export function elementWith(handlers: PointerHandlers): HTMLElement {
  const element = document.createElement('div');
  element.setPointerCapture = vi.fn<(pointerId: number) => void>();
  element.releasePointerCapture = vi.fn<(pointerId: number) => void>();
  for (const [type, handler] of Object.entries(handlers))
    element.addEventListener(type, event => handler(event as PointerEvent & KeyboardEvent));
  return element;
}

export function pointer(
  target: EventTarget,
  type: 'down' | 'move' | 'up' | 'cancel',
  clientX: number,
  clientY: number,
  init: PointerEventInit = {}
): PointerEvent {
  const event = new PointerEvent(`pointer${type}`, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    button: 0,
    clientX,
    clientY,
    ...init,
  });
  target.dispatchEvent(event);
  return event;
}

export function key(
  target: EventTarget,
  name: string,
  { type = 'keydown', ...init }: KeyboardEventInit & { type?: 'keydown' | 'keyup' } = {}
): KeyboardEvent {
  const event = new KeyboardEvent(type, { bubbles: true, cancelable: true, key: name, ...init });
  target.dispatchEvent(event);
  return event;
}

export const nextFrame = () =>
  new Promise<void>(resolve => {
    requestAnimationFrame(() => resolve());
  });

export const transactionSpy = () => vi.fn<(transaction: Transaction) => void>();

export const phasesOf = (spy: ReturnType<typeof transactionSpy>) =>
  spy.mock.calls.map(([{ phase }]) => phase);
