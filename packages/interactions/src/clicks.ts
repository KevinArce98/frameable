import { viewOf } from './dom';

type Press = { readonly pointerId: number; readonly buttons: number };

function isMadeByCode({ isTrusted, detail }: MouseEvent): boolean {
  return !isTrusted && detail === 0;
}

export function swallowClickAfter({ pointerId, buttons }: Press, pressed: Element): void {
  const view = viewOf(pressed);
  const listeners = new AbortController();
  const options = { capture: true, signal: listeners.signal };
  const stop = () => listeners.abort();
  const swallow = (event: MouseEvent) => {
    if (isMadeByCode(event)) return;
    event.preventDefault();
    event.stopPropagation();
    stop();
  };
  const swallowUntilNextTask = () => {
    view.addEventListener('click', swallow, options);
    setTimeout(stop);
  };
  if (buttons === 0) return swallowUntilNextTask();
  const listen = (type: 'pointerdown' | 'pointerup' | 'pointercancel', react: () => void) =>
    view.addEventListener(type, event => event.pointerId === pointerId && react(), options);
  listen('pointerup', swallowUntilNextTask);
  listen('pointercancel', stop);
  listen('pointerdown', stop);
}
