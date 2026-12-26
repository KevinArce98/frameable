import { screenToSurface } from 'frameable-core';
import type { Matrix, Modifiers, Point } from 'frameable-core';
import { onNextFrame } from './batch';
import type { Batch } from './batch';
import { swallowClickAfter } from './clicks';
import { DRAG_THRESHOLD } from './defaults';
import { viewOf } from './dom';
import { startEdgePan } from './edgePan';
import { claimPointer } from './pointerClaims';
import { clientPoint, distance, isHovering, readModifiers, tryCapture, tryRelease } from './events';
import type { Press } from './hold';
import { surfaceHolding } from './surface';
import type { SurfaceHandle } from './surface';

export type DragState = { delta: Point | null; modifiers: Modifiers };

export type DragHost = {
  surface: () => SurfaceHandle;
  batch?: Batch | undefined;
  dragThreshold: () => number | undefined;
  begin: (state: DragState) => void;
  update: (state: DragState) => void;
  finish: (phase: 'end' | 'cancel', state: DragState) => void;
};

export type Drag = {
  start: (event: Press, isHeld?: boolean) => void;
  cancel: () => void;
  isLive: () => boolean;
};

type Session = {
  pointerId: number;
  target: Element;
  surface: SurfaceHandle;
  matrix: Matrix;
  startScreen: Point;
  lastScreen: Point;
  start: Point;
  isMoving: boolean;
  modifiers: Modifiers;
  raf: number;
  listeners: AbortController;
  stopEdgePan: () => void;
  releaseClaim: () => void;
  unsubscribe: () => void;
};

function stateOf({ isMoving, lastScreen, matrix, start, modifiers }: Session): DragState {
  if (!isMoving) return { delta: null, modifiers };
  const { x, y } = screenToSurface(lastScreen, matrix);
  return { delta: { x: x - start.x, y: y - start.y }, modifiers };
}

export function createDrag({
  surface,
  batch,
  dragThreshold,
  begin,
  update,
  finish,
}: DragHost): Drag {
  let session: Session | null = null;

  const flush = () => {
    const s = session;
    if (!s) return;
    if (s.raf) viewOf(s.target).cancelAnimationFrame(s.raf);
    s.raf = 0;
    update(stateOf(s));
  };

  const schedule = (s: Session) => {
    if (s.isMoving && !s.raf) s.raf = onNextFrame(viewOf(s.target), flush, batch);
  };

  const close = (phase: 'end' | 'cancel') => {
    const s = session;
    if (!s) return;
    session = null;
    if (s.raf) viewOf(s.target).cancelAnimationFrame(s.raf);
    s.listeners.abort();
    s.stopEdgePan();
    s.releaseClaim();
    s.unsubscribe();
    tryRelease(s.target, s.pointerId);
    finish(phase, stateOf(s));
  };

  const open = (s: Session, event: Press) => {
    s.isMoving = true;
    s.stopEdgePan = startEdgePan(s.surface, {
      start: s.startScreen,
      client: () => s.lastScreen,
      batch,
      follow: matrix => {
        s.matrix = matrix;
        flush();
      },
    });
    swallowClickAfter(event, s.target);
    begin(stateOf(s));
  };

  const track = (s: Session, event: PointerEvent) => {
    s.modifiers = readModifiers(event);
    s.lastScreen = clientPoint(event);
    if (s.isMoving) return;
    const traveled = distance(s.startScreen, s.lastScreen);
    if (traveled > 0 && traveled >= (dragThreshold() ?? DRAG_THRESHOLD)) open(s, event);
  };

  const onPointer = (event: PointerEvent) => {
    const s = session;
    if (!s || event.pointerId !== s.pointerId) return;
    if (event.type === 'pointercancel') return close('cancel');
    if (event.type === 'pointermove' && isHovering(event)) return close('end');
    track(s, event);
    if (event.type === 'pointerup') close('end');
    else schedule(s);
  };

  const onKey = (event: KeyboardEvent) => {
    const s = session;
    if (!s) return;
    if (event.type === 'keydown' && event.key === 'Escape') {
      event.preventDefault();
      return close('cancel');
    }
    s.modifiers = readModifiers(event);
    schedule(s);
  };

  const followSurface = () => {
    if (!session) return;
    session.matrix = session.surface.getMatrix();
    schedule(session);
  };

  const start = (event: Press, isHeld = false) => {
    if (session) return;
    const { pointerId } = event;
    const target = event.currentTarget as Element;
    const currentSurface = surfaceHolding(surface(), target);
    const matrix = currentSurface.getMatrix();
    const startScreen = clientPoint(event);
    const listeners = new AbortController();
    const { signal } = listeners;
    const view = viewOf(target);
    tryCapture(target, pointerId);
    for (const type of ['pointermove', 'pointerup', 'pointercancel'] as const)
      view.addEventListener(type, onPointer, { capture: true, signal });
    view.addEventListener('keydown', onKey, { capture: true, signal });
    view.addEventListener('keyup', onKey, { capture: true, signal });
    const s: Session = {
      pointerId,
      target,
      surface: currentSurface,
      matrix,
      startScreen,
      lastScreen: startScreen,
      start: screenToSurface(startScreen, matrix),
      isMoving: false,
      modifiers: readModifiers(event),
      raf: 0,
      listeners,
      stopEdgePan: () => undefined,
      releaseClaim: claimPointer(pointerId, { cancel: () => close('cancel') }),
      unsubscribe: currentSurface.subscribe(followSurface),
    };
    session = s;
    if (isHeld) open(s, event);
  };

  return { start, cancel: () => close('cancel'), isLive: () => session !== null };
}
