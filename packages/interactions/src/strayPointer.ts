import type { PointerInput } from './events';

type PointerHandlers = {
  move: (event: PointerInput) => void;
  up: (event: PointerInput) => void;
  cancel: (event: PointerInput) => void;
};

export function followStrayPointer(
  target: Element,
  pointerId: number,
  { move, up, cancel }: PointerHandlers
): () => void {
  const listeners = new AbortController();
  const { signal } = listeners;
  const unlessDelivered = (handler: (event: PointerInput) => void) => (event: PointerEvent) => {
    if (event.pointerId === pointerId && !event.composedPath().includes(target)) handler(event);
  };
  window.addEventListener('pointermove', unlessDelivered(move), { capture: true, signal });
  window.addEventListener('pointerup', unlessDelivered(up), { capture: true, signal });
  window.addEventListener('pointercancel', unlessDelivered(cancel), { capture: true, signal });
  return () => listeners.abort();
}
