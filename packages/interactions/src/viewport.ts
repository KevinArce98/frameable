import {
  clampZoom,
  fitViewport,
  fromViewport,
  screenDeltaToSurface,
  screenToSurface,
  zoomAround,
} from 'frameable-core';
import type { FitOptions, Frame, Point, Viewport, ZoomLimits } from 'frameable-core';
import { createEdgePull, registerEdgePanner } from './edgePan';
import type { EdgeDrag } from './edgePan';
import { INTERACTIVE, clientPoint, tryCapture, tryRelease } from './events';
import { measureSurface } from './surface';
import type { Host } from './surface';

export type AutoPan = boolean | { margin?: number | undefined; speed?: number | undefined };

export type ViewportOptions = ZoomLimits & {
  viewport: Viewport;
  onChange: (viewport: Required<Viewport>) => void;
  autoPan?: AutoPan | undefined;
  disabled?: boolean | undefined;
};

export type PanState = 'idle' | 'ready' | 'panning';

export type ViewportInteractions = {
  connect: () => void;
  disconnect: () => void;
  zoomTo: (zoom: number, point?: Point) => void;
  fit: (target: Frame | readonly Frame[], options?: FitOptions) => void;
  cancel: () => void;
};

type GestureInput = Event & { scale: number; clientX: number; clientY: number };

const TEXT_ENTRY =
  'input:not([type="checkbox"], [type="radio"], [type="button"]), textarea, select, [contenteditable]:not([contenteditable="false"])';
const LINE_HEIGHT = 16;
const MAX_ZOOM_DELTA = 20;
const ZOOM_SPEED = 0.01;
const MAX_FRAME_MS = 50;

function wheelUnit({ deltaMode }: WheelEvent): number {
  if (deltaMode === WheelEvent.DOM_DELTA_LINE) return LINE_HEIGHT;
  return deltaMode === WheelEvent.DOM_DELTA_PAGE ? window.innerHeight : 1;
}

export function createViewportController({
  options,
  surface,
  setState: setPanState,
}: Host<ViewportOptions, PanState>): ViewportInteractions {
  let connection: { element: HTMLElement; listeners: AbortController } | null = null;
  let pending: { rendered: Viewport; viewport: Required<Viewport> } | null = null;
  let grab: { pointerId: number; content: Point } | null = null;
  let isSpaceHeld = false;
  let hasSpacePanned = false;
  let gestureZoom = 1;

  const elementMatrix = () => measureSurface(surface().element(), undefined);

  const toLocal = (client: Point) => screenToSurface(client, elementMatrix());

  const current = (): Required<Viewport> => {
    const { viewport } = options();
    if (pending?.rendered === viewport) return pending.viewport;
    const { zoom = 1, pan = { x: 0, y: 0 } } = viewport;
    return { zoom, pan };
  };

  const change = (next: Required<Viewport>) => {
    const { viewport: rendered, onChange } = options();
    const { zoom, pan } = current();
    if (next.zoom === zoom && next.pan.x === pan.x && next.pan.y === pan.y) return;
    const latest = { rendered, viewport: next };
    pending = latest;
    requestAnimationFrame(() => {
      if (pending === latest) pending = null;
    });
    onChange(next);
  };

  const panBy = (screenDelta: Point) => {
    const { zoom, pan } = current();
    const delta = screenDeltaToSurface(screenDelta, elementMatrix());
    change({ zoom, pan: { x: pan.x + delta.x, y: pan.y + delta.y } });
  };

  const visibleCenter = (): Point => {
    const element = surface().element();
    if (!element) return { x: 0, y: 0 };
    const { scrollLeft, scrollTop, clientWidth, clientHeight } = element;
    return { x: scrollLeft + clientWidth / 2, y: scrollTop + clientHeight / 2 };
  };

  const zoomTo = (zoom: number, point?: Point) => {
    const anchor = point ? toLocal(point) : visibleCenter();
    change(zoomAround(current(), clampZoom(zoom, options()), anchor));
  };

  const fit = (target: Frame | readonly Frame[], fitOptions?: FitOptions) => {
    const element = surface().element();
    if (!element) return;
    const { minZoom, maxZoom } = options();
    const { scrollLeft, scrollTop, clientWidth: width, clientHeight: height } = element;
    const next = fitViewport(target, { width, height }, { minZoom, maxZoom, ...fitOptions });
    if (!next) return;
    const { zoom, pan } = next;
    change({ zoom, pan: { x: pan.x + scrollLeft, y: pan.y + scrollTop } });
  };

  const report = () => {
    const resting = isSpaceHeld ? 'ready' : 'idle';
    setPanState(grab ? 'panning' : resting);
  };

  const release = () => {
    if (grab && connection) tryRelease(connection.element, grab.pointerId);
    grab = null;
    report();
  };

  const cancel = () => {
    isSpaceHeld = false;
    release();
  };

  const isInside = (event: Event) =>
    connection !== null && event.composedPath().includes(connection.element);

  const onWheel = (event: WheelEvent) => {
    if (options().disabled || event.defaultPrevented) return;
    const isZoom = event.ctrlKey || event.metaKey;
    if (!isZoom && (event.target as Element).closest('[data-frameable-ignore]')) return;
    event.preventDefault();
    const unit = wheelUnit(event);
    const { deltaX, deltaY, shiftKey } = event;
    if (isZoom) {
      const delta = Math.min(MAX_ZOOM_DELTA, Math.max(-MAX_ZOOM_DELTA, deltaY * unit));
      zoomTo(current().zoom * Math.exp(-delta * ZOOM_SPEED), clientPoint(event));
      return;
    }
    const isSideways = shiftKey && deltaX === 0;
    panBy(isSideways ? { x: -deltaY * unit, y: 0 } : { x: -deltaX * unit, y: -deltaY * unit });
  };

  const onGesture = (event: Event) => {
    if (options().disabled) return;
    event.preventDefault();
    const gesture = event as GestureInput;
    if (event.type === 'gesturestart') gestureZoom = current().zoom;
    else zoomTo(gestureZoom * gesture.scale, clientPoint(gesture));
  };

  const onPointerDown = (event: PointerEvent) => {
    const { pointerId, button } = event;
    const pans = button === 1 || (button === 0 && isSpaceHeld);
    if (!connection || !pans || grab || options().disabled || !isInside(event)) return;
    event.stopImmediatePropagation();
    hasSpacePanned = isSpaceHeld;
    const content = screenToSurface(toLocal(clientPoint(event)), fromViewport(current()));
    grab = { pointerId, content };
    tryCapture(connection.element, pointerId);
    report();
  };

  const onMouseDown = (event: MouseEvent) => {
    if (!grab || !isInside(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerId !== grab?.pointerId) return;
    event.stopImmediatePropagation();
    const { zoom } = current();
    const { x, y } = toLocal(clientPoint(event));
    change({ zoom, pan: { x: x - grab.content.x * zoom, y: y - grab.content.y * zoom } });
  };

  const onPointerEnd = (event: PointerEvent) => {
    if (event.pointerId !== grab?.pointerId) return;
    event.stopImmediatePropagation();
    release();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const { key, target } = event;
    if (key !== ' ' || !connection || options().disabled || !(target instanceof Element)) return;
    if (target.closest(TEXT_ENTRY)) return;
    const { element } = connection;
    const wouldScroll = !target.closest(INTERACTIVE);
    if (wouldScroll && (element.contains(target) || element.matches(':hover')))
      event.preventDefault();
    if (isSpaceHeld) return;
    isSpaceHeld = true;
    hasSpacePanned = false;
    report();
  };

  const onKeyUp = (event: KeyboardEvent) => {
    if (event.key !== ' ' || !isSpaceHeld) return;
    if (hasSpacePanned) event.preventDefault();
    isSpaceHeld = false;
    report();
  };

  const panAtEdges = (drag: EdgeDrag) => {
    if (!connection) return () => undefined;
    const { element, listeners } = connection;
    const pullOf = createEdgePull(element, drag);
    let raf = 0;
    let previous = 0;
    const step = (now: number) => {
      if (listeners.signal.aborted) return;
      raf = requestAnimationFrame(step);
      const seconds = Math.min(now - (previous || now), MAX_FRAME_MS) / 1000;
      previous = now;
      const { autoPan = true, disabled } = options();
      if (!autoPan || disabled) return;
      const { margin = 40, speed = 800 } = autoPan === true ? {} : autoPan;
      const pull = pullOf(margin);
      const distance = speed * seconds;
      if (pull.x || pull.y) panBy({ x: pull.x * distance, y: pull.y * distance });
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  };

  const disconnect = () => {
    if (!connection) return;
    cancel();
    connection.listeners.abort();
    connection = null;
  };

  const connect = () => {
    const element = surface().element();
    if (element === (connection?.element ?? null)) return;
    disconnect();
    if (!element) return;
    const listeners = new AbortController();
    const { signal } = listeners;
    connection = { element, listeners };
    element.addEventListener('wheel', onWheel, { passive: false, signal });
    if (!navigator.maxTouchPoints) {
      element.addEventListener('gesturestart', onGesture, { signal });
      element.addEventListener('gesturechange', onGesture, { signal });
    }
    window.addEventListener('pointerdown', onPointerDown, { capture: true, signal });
    window.addEventListener('mousedown', onMouseDown, { capture: true, signal });
    window.addEventListener('pointermove', onPointerMove, { capture: true, signal });
    window.addEventListener('pointerup', onPointerEnd, { capture: true, signal });
    window.addEventListener('pointercancel', onPointerEnd, { capture: true, signal });
    window.addEventListener('keydown', onKeyDown, { signal });
    window.addEventListener('keyup', onKeyUp, { signal });
    window.addEventListener('blur', cancel, { signal });
    signal.addEventListener('abort', registerEdgePanner(element, panAtEdges));
  };

  return { connect, disconnect, zoomTo, fit, cancel };
}
