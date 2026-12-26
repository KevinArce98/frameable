import { viewOf } from './dom';
import type { PointerInput } from './events';

type PointerHandlers = {
  move: (event: PointerInput) => void;
  up: (event: PointerInput) => void;
  cancel: (event: PointerInput) => void;
};

type PointerEventType = 'pointermove' | 'pointerup' | 'pointercancel';

export function followStrayPointer(
  target: Element,
  pointerId: number,
  { move, up, cancel }: PointerHandlers
): () => void {
  const listeners = new AbortController();
  const { signal } = listeners;
  const view = viewOf(target);
  const follow = (type: PointerEventType, handler: (event: PointerInput) => void) => {
    const listen = (capture: boolean) =>
      view.addEventListener(
        type,
        event => {
          const reachesTarget = event.composedPath().includes(target);
          if (event.pointerId === pointerId && reachesTarget !== capture) handler(event);
        },
        { capture, signal }
      );
    listen(true);
    listen(false);
  };
  follow('pointermove', move);
  follow('pointerup', up);
  follow('pointercancel', cancel);
  return () => listeners.abort();
}
