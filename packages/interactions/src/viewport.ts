import {
  addSample,
  clampViewport,
  clampZoom,
  fitViewport,
  fromViewport,
  glideOffset,
  interpolateViewport,
  revealViewport,
  screenDeltaToSurface,
  screenToSurface,
  zoomAround,
} from 'frameable-core';
import type {
  FitOptions,
  Frame,
  Point,
  PointSample,
  RevealOptions,
  Viewport,
  ZoomLimits,
} from 'frameable-core';
import { onNextFrame } from './batch';
import { swallowClickAfter } from './clicks';
import { ARROWS } from './defaults';
import { composedElements, matchesAny, viewOf } from './dom';
import { createEdgePull, edgeZoneOf, everyFrame, registerEdgePanner } from './edgePan';
import type { AutoPan, PannedDrag } from './edgePan';
import {
  INTERACTIVE,
  clientPoint,
  distance,
  isHovering,
  isMainPress,
  pressesContent,
  shortcutKey,
  tryCapture,
  tryRelease,
} from './events';
import { endGlides, planGlide } from './inertia';
import type { Inertia } from './inertia';
import { prefersReducedMotion } from './motion';
import {
  belongsToGesture,
  claimPointer,
  interruptPointers,
  slackOf,
  yieldToPan,
} from './pointerClaims';
import { measureSurface } from './surface';
import type { Host } from './surface';

export type ViewportOptions = ZoomLimits & {
  viewport: Viewport;
  onChange: (viewport: Required<Viewport>) => void;
  autoPan?: AutoPan | undefined;
  bounds?: Frame | undefined;
  touch?: boolean | undefined;
  wheel?: WheelMode | undefined;
  panOnDrag?: PanOnDrag | undefined;
  shortcuts?: boolean | undefined;
  inertia?: Inertia | undefined;
  disabled?: boolean | undefined;
};

export type WheelMode = 'pan' | 'zoom' | false;

export type PanOnDrag = boolean | 'background';

export type PanState = 'idle' | 'ready' | 'panning';

export type AnimationOptions = { duration?: number | undefined };

export type ViewportInteractions = {
  connect: () => void;
  disconnect: () => void;
  zoomTo: (zoom: number, point?: Point, options?: AnimationOptions) => void;
  fit: (target: Frame | readonly Frame[], options?: FitOptions & AnimationOptions) => void;
  reveal: (target: Frame | readonly Frame[], options?: RevealOptions & AnimationOptions) => void;
  cancel: () => void;
};

type Press = { pointerId: number; start: Point; isExclusive: boolean };

type Grab = Press & {
  content: Point | null;
  samples: PointSample[];
  releaseClaim: () => void;
};

type Contact = { pointerId: number; client: Point };

type ContactPair = readonly [Contact, Contact];

type TouchGesture = { contacts: ContactPair; content: readonly [Point, Point] };

type GestureInput = Event & { scale: number; clientX: number; clientY: number };

const TEXT_ENTRY =
  'input:not([type="checkbox"], [type="radio"], [type="button"]), textarea, select, [contenteditable]:not([contenteditable="false"])';
const LINE_HEIGHT = 16;
const DRAG_THRESHOLD = 3;
const MAX_ZOOM_DELTA = 20;
const ZOOM_SPEED = 0.01;
const PENDING_MS = 150;
const PAN_STEP = 40;
const LARGE_PAN_STEP = 200;
const ZOOM_KEYS: Record<string, number> = { '+': 1.25, '=': 1.25, '-': 0.8, _: 0.8 };

export function panStateFor(
  reported: PanState,
  { panOnDrag, disabled }: { panOnDrag?: PanOnDrag | undefined; disabled?: boolean | undefined }
): PanState {
  return reported === 'idle' && panOnDrag === true && !disabled ? 'ready' : reported;
}

function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function isNear(a: Required<Viewport>, b: Required<Viewport>): boolean {
  return Math.abs(a.zoom - b.zoom) <= 0.01 && distance(a.pan, b.pan) <= 1;
}

function isIgnored(event: Event): boolean {
  return matchesAny(composedElements(event), '[data-frameable-ignore]');
}

function wheelUnit({ deltaMode }: WheelEvent, { innerHeight }: Window): number {
  if (deltaMode === WheelEvent.DOM_DELTA_LINE) return LINE_HEIGHT;
  return deltaMode === WheelEvent.DOM_DELTA_PAGE ? innerHeight : 1;
}

export function createViewportController({
  options,
  surface,
  setState: setPanState,
  batch,
}: Host<ViewportOptions, PanState>): ViewportInteractions {
  let connection: { element: HTMLElement; listeners: AbortController } | null = null;
  let pending: { rendered: Viewport; viewport: Required<Viewport> } | null = null;
  let grab: Grab | null = null;
  let isSpaceHeld = false;
  let hasSpacePanned = false;
  let gestureZoom = 1;
  let touches: Contact[] = [];
  let touchGesture: TouchGesture | null = null;
  let animation = 0;
  let forgetting: ReturnType<typeof setTimeout> | undefined;

  const view = () => viewOf(connection?.element ?? surface().element());

  const elementMatrix = () => measureSurface(surface().element(), undefined);

  const toLocal = (client: Point) => screenToSurface(client, elementMatrix());

  const rendered = (): Required<Viewport> => {
    const { zoom = 1, pan = { x: 0, y: 0 } } = options().viewport;
    return { zoom, pan: { ...pan } };
  };

  const current = (): Required<Viewport> =>
    pending?.rendered === options().viewport ? pending.viewport : rendered();

  const withinBounds = (viewport: Required<Viewport>): Required<Viewport> => {
    const { bounds } = options();
    const element = surface().element();
    if (!bounds || !element) return viewport;
    const { scrollLeft, scrollTop, clientWidth: width, clientHeight: height } = element;
    const { zoom, pan } = viewport;
    const unscrolled = { zoom, pan: { x: pan.x - scrollLeft, y: pan.y - scrollTop } };
    const clamped = clampViewport(unscrolled, { width, height }, bounds).pan;
    return { zoom, pan: { x: clamped.x + scrollLeft, y: clamped.y + scrollTop } };
  };

  const forgetPending = () => {
    clearTimeout(forgetting);
    pending = null;
  };

  const change = (requested: Required<Viewport>) => {
    const next = withinBounds(requested);
    const { viewport, onChange } = options();
    const { zoom, pan } = current();
    if (next.zoom === zoom && next.pan.x === pan.x && next.pan.y === pan.y) return;
    if (pending?.rendered !== viewport) {
      clearTimeout(forgetting);
      forgetting = setTimeout(forgetPending, PENDING_MS);
    }
    pending = { rendered: viewport, viewport: next };
    onChange({ zoom: next.zoom, pan: { ...next.pan } });
  };

  const stopAnimation = () => {
    if (animation) view().cancelAnimationFrame(animation);
    animation = 0;
  };

  const animate = (
    duration: number,
    viewportAt: (elapsed: number, from: Required<Viewport>) => Required<Viewport>
  ) => {
    const start = (startedAt: number) => {
      const from = current();
      let expected = [rendered()];
      const isExpected = () => {
        const latest = rendered();
        const answered = expected.findIndex(viewport => isNear(viewport, latest));
        expected = expected.slice(Math.max(answered, 0));
        return answered >= 0;
      };
      const step = (now: number) => {
        if (!isExpected()) return stopAnimation();
        const elapsed = Math.min(now - startedAt, duration);
        animation = elapsed < duration ? onNextFrame(view(), step, batch) : 0;
        const next = withinBounds(viewportAt(elapsed, from));
        expected.push(next);
        change(next);
        queueMicrotask(() => {
          if (!isExpected()) expected = [rendered()];
        });
      };
      step(startedAt);
    };
    animation = onNextFrame(view(), start, batch);
  };

  const changeOver = (duration: number, requested: Required<Viewport>) => {
    stopAnimation();
    if (duration <= 0 || prefersReducedMotion()) return change(requested);
    const to = withinBounds(requested);
    animate(duration, (elapsed, from) =>
      interpolateViewport(from, to, 1 - (1 - elapsed / duration) ** 3)
    );
  };

  const glideOn = (samples: readonly PointSample[]) => {
    const glide = planGlide(samples, elementMatrix(), options().inertia);
    if (!glide) return;
    animate(glide.duration, (elapsed, { zoom, pan }) => {
      const { x, y } = glideOffset(glide, elapsed);
      return { zoom, pan: { x: pan.x + x, y: pan.y + y } };
    });
  };

  const panBy = (screenDelta: Point) => {
    stopAnimation();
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

  const zoomTo = (zoom: number, point?: Point, { duration = 0 }: AnimationOptions = {}) => {
    const anchor = point ? toLocal(point) : visibleCenter();
    changeOver(duration, zoomAround(current(), clampZoom(zoom, options()), anchor));
  };

  const fit = (
    target: Frame | readonly Frame[],
    { duration = 0, ...fitOptions }: FitOptions & AnimationOptions = {}
  ) => {
    const element = surface().element();
    if (!element) return;
    const { minZoom, maxZoom } = options();
    const { scrollLeft, scrollTop, clientWidth: width, clientHeight: height } = element;
    const next = fitViewport(target, { width, height }, { minZoom, maxZoom, ...fitOptions });
    if (!next) return;
    const { zoom, pan } = next;
    changeOver(duration, { zoom, pan: { x: pan.x + scrollLeft, y: pan.y + scrollTop } });
  };

  const reveal = (
    target: Frame | readonly Frame[],
    { duration = 0, padding }: RevealOptions & AnimationOptions = {}
  ) => {
    const element = surface().element();
    if (!element) return;
    const { scrollLeft, scrollTop, clientWidth: width, clientHeight: height } = element;
    const { zoom, pan } = current();
    const unscrolled = { zoom, pan: { x: pan.x - scrollLeft, y: pan.y - scrollTop } };
    const next = revealViewport(unscrolled, { width, height }, target, { padding });
    changeOver(duration, {
      zoom,
      pan: { x: next.pan.x + scrollLeft, y: next.pan.y + scrollTop },
    });
  };

  const report = () => {
    const resting = isSpaceHeld ? 'ready' : 'idle';
    const isPanning = touchGesture !== null || grab?.isExclusive || Boolean(grab?.content);
    setPanState(isPanning ? 'panning' : resting);
  };

  const release = () => {
    if (grab?.content && connection) tryRelease(connection.element, grab.pointerId);
    grab?.releaseClaim();
    grab = null;
    touchGesture = null;
    report();
  };

  const letGo = () => {
    touches = [];
    isSpaceHeld = false;
    release();
  };

  const cancel = () => {
    stopAnimation();
    forgetPending();
    letGo();
  };

  const isInside = (event: Event) =>
    connection !== null && event.composedPath().includes(connection.element);

  const onWheel = (event: WheelEvent) => {
    if (!connection || options().disabled || event.defaultPrevented) return;
    const { wheel = 'pan' } = options();
    const hasCommand = event.ctrlKey || event.metaKey;
    if (!hasCommand && (wheel === false || isIgnored(event))) return;
    const isZoom = hasCommand || (wheel === 'zoom' && !event.shiftKey);
    event.preventDefault();
    const unit = wheelUnit(event, view());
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

  const handlesTouch = () => {
    const { touch = true, disabled } = options();
    return touch && !disabled;
  };

  const contentUnder = (client: Point) => screenToSurface(toLocal(client), fromViewport(current()));

  const startTouchGesture = (contacts: ContactPair) => {
    release();
    stopAnimation();
    interruptPointers(
      contacts.map(({ pointerId }) => pointerId),
      true
    );
    touchGesture = {
      contacts,
      content: [contentUnder(contacts[0].client), contentUnder(contacts[1].client)],
    };
    report();
  };

  const startPan = (press: Press) => {
    grab = {
      ...press,
      content: contentUnder(press.start),
      samples: [],
      releaseClaim: claimPointer(press.pointerId, { cancel: release }),
    };
    if (connection) tryCapture(connection.element, press.pointerId);
    report();
  };

  const followTouches = ({ contacts, content }: TouchGesture) => {
    const [first, second] = [toLocal(contacts[0].client), toLocal(contacts[1].client)];
    const spread = distance(...content);
    const zoom = spread ? clampZoom(distance(first, second) / spread, options()) : current().zoom;
    const anchor = midpoint(...content);
    const { x, y } = midpoint(first, second);
    change({ zoom, pan: { x: x - anchor.x * zoom, y: y - anchor.y * zoom } });
  };

  const onTouchDown = (event: PointerEvent) => {
    if (!handlesTouch() || !isInside(event)) return;
    if (touchGesture) return event.stopImmediatePropagation();
    if (event.isPrimary) touches = [];
    if (!isIgnored(event)) touches.push({ pointerId: event.pointerId, client: clientPoint(event) });
  };

  const onTouchMove = (event: PointerEvent) => {
    const touch = touches.find(({ pointerId }) => pointerId === event.pointerId);
    if (!touch) return;
    const [first, second] = touches;
    if (!touchGesture && first && second) {
      if (touches.some(({ pointerId }) => belongsToGesture(pointerId))) touches = [];
      else if (handlesTouch()) startTouchGesture([first, second]);
    }
    touch.client = clientPoint(event);
    if (!touchGesture) return;
    event.stopImmediatePropagation();
    followTouches(touchGesture);
  };

  const onTouchEnd = ({ pointerId }: PointerEvent) => {
    touches = touches.filter(touch => touch.pointerId !== pointerId);
    if (!touchGesture?.contacts.some(contact => contact.pointerId === pointerId)) return;
    touchGesture = null;
    const [remaining] = touches;
    const { panOnDrag } = options();
    if (!remaining || !panOnDrag) return report();
    const { pointerId: heldId, client: start } = remaining;
    startPan({ pointerId: heldId, start, isExclusive: panOnDrag === true });
  };

  const onTouchStart = (event: TouchEvent) => {
    if (event.touches.length > 1 && handlesTouch() && !isIgnored(event)) event.preventDefault();
  };

  const pansOnDrag = (event: PointerEvent, element: Element) => {
    const { panOnDrag = false, touch = true } = options();
    if (!panOnDrag || !isMainPress(event)) return false;
    if (event.pointerType === 'touch' && !touch) return false;
    if (panOnDrag === 'background' && (event.shiftKey || event.altKey)) return false;
    const path = composedElements(event);
    return !pressesContent(path.slice(0, path.indexOf(element)));
  };

  const onPointerDown = (event: PointerEvent) => {
    const { pointerId, button } = event;
    if (event.pointerType === 'touch') onTouchDown(event);
    if (!connection || touchGesture || options().disabled || !isInside(event)) return;
    stopAnimation();
    if (grab && grab.pointerId !== pointerId) {
      if (grab.isExclusive) event.stopImmediatePropagation();
      return;
    }
    release();
    const pansAtOnce = button === 1 || (button === 0 && isSpaceHeld);
    if (!pansAtOnce && !pansOnDrag(event, connection.element)) return;
    const isExclusive = pansAtOnce || options().panOnDrag === true;
    const press = { pointerId, start: clientPoint(event), isExclusive };
    if (isExclusive) event.stopImmediatePropagation();
    endGlides();
    hasSpacePanned = isSpaceHeld;
    if (pansAtOnce) return startPan(press);
    grab = { ...press, content: null, samples: [], releaseClaim: () => undefined };
    report();
  };

  const onMouseDown = (event: MouseEvent) => {
    if (!grab?.isExclusive || !isInside(event)) return;
    if (grab.content) event.preventDefault();
    event.stopImmediatePropagation();
  };

  const keepStillWhileGrabbed = (event: Event) => {
    if (grab && event.cancelable) event.preventDefault();
  };

  const onPointerMove = (event: PointerEvent) => {
    onTouchMove(event);
    if (event.pointerId !== grab?.pointerId) return;
    if (isHovering(event)) return release();
    if (grab.isExclusive) event.stopImmediatePropagation();
    if (!grab.content) {
      const traveled = distance(grab.start, clientPoint(event));
      if (traveled < DRAG_THRESHOLD || traveled <= slackOf(grab.pointerId)) return;
      if (!yieldToPan(grab.pointerId)) return release();
      startPan(grab);
    }
    if (!grab.content) return;
    const client = clientPoint(event);
    grab.samples = addSample(grab.samples, { ...client, time: performance.now() });
    const { zoom } = current();
    const { x, y } = toLocal(client);
    change({ zoom, pan: { x: x - grab.content.x * zoom, y: y - grab.content.y * zoom } });
  };

  const onPointerEnd = (event: PointerEvent) => {
    onTouchEnd(event);
    if (!connection || event.pointerId !== grab?.pointerId) return;
    if (grab.isExclusive) event.stopImmediatePropagation();
    if (event.button === 0 && grab.content)
      swallowClickAfter({ pointerId: grab.pointerId, buttons: 0 }, connection.element);
    const { samples } = grab;
    release();
    if (event.type === 'pointerup') glideOn(samples);
  };

  const zoomFromKeyboard = (event: KeyboardEvent) => {
    const { shortcuts = true, disabled } = options();
    if (disabled || !shortcuts || event.defaultPrevented || !isInside(event)) return;
    const key = shortcutKey(event);
    const factor = ZOOM_KEYS[key];
    if (event.altKey || (key !== '0' && factor === undefined)) return;
    event.preventDefault();
    zoomTo(factor === undefined ? 1 : current().zoom * factor);
  };

  const panFromKeyboard = (event: KeyboardEvent) => {
    const { shortcuts = true, disabled } = options();
    const arrow = ARROWS[event.key];
    if (!arrow || disabled || !shortcuts || event.defaultPrevented || event.altKey) return;
    if (composedElements(event)[0] !== connection?.element) return;
    event.preventDefault();
    const step = event.shiftKey ? LARGE_PAN_STEP : PAN_STEP;
    panBy({ x: -arrow.x * step, y: -arrow.y * step });
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey) zoomFromKeyboard(event);
    else panFromKeyboard(event);
    if (event.key !== ' ' || !connection || options().disabled) return;
    const focused = composedElements(event);
    if (focused.length === 0 || matchesAny(focused, TEXT_ENTRY)) return;
    const wouldScroll = !matchesAny(focused, INTERACTIVE);
    if (wouldScroll && (isInside(event) || connection.element.matches(':hover')))
      event.preventDefault();
    if (isSpaceHeld) return;
    isSpaceHeld = true;
    hasSpacePanned = false;
    report();
  };

  const onKeyUp = (event: KeyboardEvent) => {
    const releasesSpace = event.key === ' ' || event.key === 'Meta';
    if (!isSpaceHeld || !releasesSpace) return;
    if (hasSpacePanned) event.preventDefault();
    isSpaceHeld = false;
    report();
  };

  const panAtEdges = (drag: PannedDrag) => {
    if (!connection) return () => undefined;
    const { element, listeners } = connection;
    const pullOf = createEdgePull(element, drag);
    return everyFrame(
      view(),
      seconds => {
        const { autoPan, disabled } = options();
        const zone = edgeZoneOf(autoPan);
        if (!zone || disabled || listeners.signal.aborted) return;
        const { margin, speed } = zone;
        const pull = pullOf(margin);
        const pixels = speed * seconds;
        if (!pull.x && !pull.y) return;
        const previous = measureSurface(element, current());
        panBy({ x: pull.x * pixels, y: pull.y * pixels });
        drag.follow(measureSurface(element, current()), previous);
      },
      batch
    );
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
    const host = view();
    connection = { element, listeners };
    element.addEventListener('wheel', onWheel, { passive: false, signal });
    element.addEventListener('touchstart', onTouchStart, { passive: false, signal });
    element.addEventListener('touchmove', keepStillWhileGrabbed, { passive: false, signal });
    if (!navigator.maxTouchPoints) {
      element.addEventListener('gesturestart', onGesture, { signal });
      element.addEventListener('gesturechange', onGesture, { signal });
    }
    host.addEventListener('pointerdown', onPointerDown, { capture: true, signal });
    host.addEventListener('mousedown', onMouseDown, { capture: true, signal });
    host.addEventListener('selectstart', keepStillWhileGrabbed, { capture: true, signal });
    host.addEventListener('dragstart', keepStillWhileGrabbed, { capture: true, signal });
    host.addEventListener('pointermove', onPointerMove, { capture: true, signal });
    host.addEventListener('pointerup', onPointerEnd, { capture: true, signal });
    host.addEventListener('pointercancel', onPointerEnd, { capture: true, signal });
    host.addEventListener('keydown', onKeyDown, { signal });
    host.addEventListener('keyup', onKeyUp, { signal });
    host.addEventListener('blur', letGo, { signal });
    signal.addEventListener('abort', registerEdgePanner(element, panAtEdges));
  };

  return { connect, disconnect, zoomTo, fit, reveal, cancel };
}
