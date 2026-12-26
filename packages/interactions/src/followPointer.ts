import { viewOf } from './dom';
import type { PointerInput } from './events';

type PointerListener = (event: PointerInput) => void;

export type PointerListeners = {
  move: PointerListener;
  up: PointerListener;
  cancel: PointerListener;
};

export function followPointer(
  target: Element,
  { move, up, cancel }: PointerListeners,
  hasOwnHandlers: boolean
): () => void {
  const listeners = new AbortController();
  const { signal } = listeners;
  const view = viewOf(target);
  const isStray = (event: PointerEvent) =>
    !hasOwnHandlers || !event.composedPath().includes(target);
  const follow = (
    type: 'pointermove' | 'pointerup' | 'pointercancel',
    listener: PointerListener
  ) => {
    for (const capture of [true, false])
      view.addEventListener(
        type,
        event => {
          if (isStray(event) === capture) listener(event);
        },
        { capture, signal }
      );
  };
  follow('pointermove', move);
  follow('pointerup', up);
  follow('pointercancel', cancel);
  return () => listeners.abort();
}
