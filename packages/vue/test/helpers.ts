import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import type { Component } from 'vue';
import { vi } from 'vitest';
import type { Mock } from 'vitest';
import type { Frame } from '../src';

export const start: Frame = { x: 10, y: 10, width: 100, height: 50, rotation: 0 };

export function mockPointerCapture(): Record<
  'setPointerCapture' | 'releasePointerCapture',
  Mock<(pointerId: number) => void>
> {
  const setPointerCapture = vi.fn<(pointerId: number) => void>();
  const releasePointerCapture = vi.fn<(pointerId: number) => void>();
  Object.assign(HTMLElement.prototype, { setPointerCapture, releasePointerCapture });
  return { setPointerCapture, releasePointerCapture };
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
  init: KeyboardEventInit & { type?: 'keydown' | 'keyup' } = {}
): KeyboardEvent {
  const { type = 'keydown', ...rest } = init;
  const event = new KeyboardEvent(type, { bubbles: true, cancelable: true, key: name, ...rest });
  target.dispatchEvent(event);
  return event;
}

export const fakeFrames = () =>
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });

export async function passFrames(count: number): Promise<void> {
  for (let passed = 0; passed < count; passed += 1) {
    vi.advanceTimersToNextFrame();
    await nextTick();
  }
}

export async function nextFrame(): Promise<void> {
  await new Promise<void>(resolve => {
    requestAnimationFrame(() => resolve());
  });
  await nextTick();
}

export function find(wrapper: ReturnType<typeof mount>, id: string): HTMLElement {
  return wrapper.get<HTMLElement>(`[data-testid="${id}"]`).element;
}

export function phasesOf(spy: { mock: { calls: { phase: string }[][] } }): string[] {
  return spy.mock.calls.flatMap(([transaction]) => (transaction ? [transaction.phase] : []));
}

export function attach(component: Component) {
  const wrapper = mount(component, { attachTo: document.body });
  waitForNextMillisecond();
  return wrapper;
}

function waitForNextMillisecond(): void {
  const attachedAt = Date.now();
  while (Date.now() === attachedAt);
}
