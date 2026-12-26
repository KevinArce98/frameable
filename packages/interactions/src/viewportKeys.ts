import { ARROWS } from './defaults';
import { composedElements, isInside } from './dom';
import { shortcutKey } from './events';
import type { ViewportPart } from './viewportStore';

const PAN_STEP = 40;
const LARGE_PAN_STEP = 200;
const ZOOM_KEYS: Record<string, number> = { '+': 1.25, '=': 1.25, '-': 0.8, _: 0.8 };

export function createKeyInput({ element, options, store }: ViewportPart) {
  const zoom = (event: KeyboardEvent) => {
    const key = shortcutKey(event);
    const factor = ZOOM_KEYS[key];
    if (key !== '0' && factor === undefined) return;
    event.preventDefault();
    store.zoomTo(factor === undefined ? 1 : store.current().zoom * factor);
  };

  const pan = (event: KeyboardEvent) => {
    const arrow = ARROWS[event.key];
    if (!arrow || composedElements(event)[0] !== element) return;
    event.preventDefault();
    const step = event.shiftKey ? LARGE_PAN_STEP : PAN_STEP;
    store.panBy({ x: -arrow.x * step, y: -arrow.y * step });
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const { shortcuts = true, disabled } = options();
    if (disabled || !shortcuts || event.defaultPrevented || event.altKey) return;
    if (!isInside(event, element)) return;
    if (event.metaKey || event.ctrlKey) zoom(event);
    else pan(event);
  };

  return { onKeyDown };
}
