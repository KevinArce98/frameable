import { viewOf } from './dom';
import { clientPoint, isOnIgnored } from './events';
import type { ViewportPart } from './viewportStore';

type GestureInput = Event & { scale: number; clientX: number; clientY: number };

const LINE_HEIGHT = 16;
const MAX_ZOOM_DELTA = 20;
const ZOOM_SPEED = 0.01;

function pixelsPerUnit({ deltaMode }: WheelEvent, { innerHeight }: Window): number {
  if (deltaMode === WheelEvent.DOM_DELTA_LINE) return LINE_HEIGHT;
  return deltaMode === WheelEvent.DOM_DELTA_PAGE ? innerHeight : 1;
}

export function createWheelInput({ element, options, store }: ViewportPart) {
  let zoomAtStart = 1;

  const onWheel = (event: WheelEvent) => {
    const { wheel = 'pan', disabled } = options();
    if (disabled || wheel === false || event.defaultPrevented) return;
    const hasCommand = event.ctrlKey || event.metaKey;
    if (!hasCommand && (wheel === 'page' || isOnIgnored(event))) return;
    event.preventDefault();
    const { deltaX, deltaY, shiftKey } = event;
    const unit = pixelsPerUnit(event, viewOf(element));
    if (hasCommand || (wheel === 'zoom' && !shiftKey)) {
      const delta = Math.min(MAX_ZOOM_DELTA, Math.max(-MAX_ZOOM_DELTA, deltaY * unit));
      store.zoomTo(store.current().zoom * Math.exp(-delta * ZOOM_SPEED), {
        point: clientPoint(event),
      });
      return;
    }
    const isSideways = shiftKey && deltaX === 0;
    store.panBy(
      isSideways ? { x: -deltaY * unit, y: 0 } : { x: -deltaX * unit, y: -deltaY * unit }
    );
  };

  const onGesture = (event: Event) => {
    const { wheel, disabled } = options();
    if (disabled || wheel === false) return;
    event.preventDefault();
    const gesture = event as GestureInput;
    if (event.type === 'gesturestart') zoomAtStart = store.current().zoom;
    else store.zoomTo(zoomAtStart * gesture.scale, { point: clientPoint(gesture) });
  };

  return { onWheel, onGesture };
}
