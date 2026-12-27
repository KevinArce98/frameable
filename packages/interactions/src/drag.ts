import { addSample, screenToSurface } from 'frameable-core';
import type { Matrix, Modifiers, Point, PointSample } from 'frameable-core';
import { onNextFrame } from './batch';
import type { Batch } from './batch';
import { swallowClickAfter } from './clicks';
import { DRAG_THRESHOLD } from './defaults';
import { viewOf } from './dom';
import { startEdgePan } from './edgePan';
import {
  clientPoint,
  distance,
  isHovering,
  listenForKeys,
  readModifiers,
  sameModifiers,
  tryCapture,
  tryRelease,
} from './events';
import type { PointerInput } from './events';
import { followPointer } from './followPointer';
import type { Press } from './hold';
import { claimPointer } from './pointerClaims';
import type { Claim } from './pointerClaims';
import type { SurfaceHandle } from './surface';

export type DragState = {
  start: Point;
  point: Point | null;
  hasMoved: boolean;
  isLost: boolean;
  matrix: Matrix;
  modifiers: Modifiers;
  samples: readonly PointSample[];
};

export type DragHost = {
  batch?: Batch | undefined;
  dragThreshold: () => number | undefined;
  hasOwnHandlers?: boolean;
  capturesAt?: 'press' | 'threshold';
  claim?: Omit<Claim, 'cancel'>;
  ignoresMove?: (event: PointerInput) => boolean;
  begin: (state: DragState) => void;
  update: (state: DragState) => void;
  finish: (phase: 'end' | 'cancel', state: DragState) => void;
};

export type DragStart = {
  surface: SurfaceHandle;
  startsAt?: Point | undefined;
  isHeld?: boolean;
  pansAtEdges?: boolean;
};

export type Drag = {
  start: (event: Press, options: DragStart) => void;
  pointerMove: (event: PointerInput) => void;
  pointerUp: (event: PointerInput) => void;
  pointerCancel: (event: PointerInput) => void;
  remeasure: () => void;
  end: () => void;
  cancel: () => void;
  isLive: () => boolean;
};

type Session = {
  pointerId: number;
  target: Element;
  view: Window;
  surface: SurfaceHandle;
  matrix: Matrix;
  pressedAt: Point;
  client: Point;
  start: Point;
  isOpen: boolean;
  hasMoved: boolean;
  isLost: boolean;
  pansAtEdges: boolean;
  modifiers: Modifiers;
  samples: PointSample[];
  raf: number;
  cleanups: (() => void)[];
};

function stateOf(session: Session): DragState {
  const { client, isOpen, start, matrix, hasMoved, isLost, modifiers, samples } = session;
  const point = isOpen ? screenToSurface(client, matrix) : null;
  return { start, point, hasMoved, isLost, matrix, modifiers, samples };
}

export function travelOf({ start, point }: DragState): Point | null {
  return point && { x: point.x - start.x, y: point.y - start.y };
}

function sampleOf(client: Point): PointSample {
  return { ...client, time: performance.now() };
}

export function createDrag({
  batch,
  dragThreshold,
  hasOwnHandlers = false,
  capturesAt = 'press',
  claim,
  ignoresMove = () => false,
  begin,
  update,
  finish,
}: DragHost): Drag {
  let session: Session | null = null;

  const flush = () => {
    const s = session;
    if (!s) return;
    if (s.raf) s.view.cancelAnimationFrame(s.raf);
    s.raf = 0;
    update(stateOf(s));
  };

  const schedule = (s: Session) => {
    if (s.isOpen && !s.raf) s.raf = onNextFrame(s.view, flush, batch);
  };

  const close = (phase: 'end' | 'cancel') => {
    const s = session;
    if (!s) return;
    session = null;
    if (s.raf) s.view.cancelAnimationFrame(s.raf);
    for (const cleanUp of s.cleanups) cleanUp();
    tryRelease(s.target, s.pointerId);
    finish(phase, stateOf(s));
  };

  const endLost = () => {
    if (session) session.isLost = true;
    close('end');
  };

  const cancel = () => close('cancel');

  const end = () => {
    if (session?.isOpen) endLost();
    else cancel();
  };

  const open = (s: Session, event: Press) => {
    s.isOpen = true;
    swallowClickAfter(event, s.target);
    if (capturesAt === 'threshold') tryCapture(s.target, s.pointerId);
    if (s.pansAtEdges)
      s.cleanups.push(
        startEdgePan(s.surface, {
          start: s.pressedAt,
          client: () => s.client,
          batch,
          follow: matrix => {
            s.matrix = matrix;
            flush();
          },
        })
      );
    begin(stateOf(s));
  };

  const sessionOf = ({ pointerId }: PointerInput) =>
    session?.pointerId === pointerId ? session : null;

  const track = (s: Session, event: PointerInput): boolean => {
    s.modifiers = readModifiers(event);
    s.client = clientPoint(event);
    s.samples = addSample(s.samples, sampleOf(s.client));
    const traveled = distance(s.pressedAt, s.client);
    const threshold = s.isOpen ? 0 : (dragThreshold() ?? DRAG_THRESHOLD);
    if (traveled > 0 && traveled >= threshold) s.hasMoved = true;
    if (s.hasMoved && !s.isOpen) open(s, event);
    return session === s;
  };

  const pointerMove = (event: PointerInput) => {
    const s = sessionOf(event);
    if (!s || ignoresMove(event)) return;
    if (isHovering(event)) endLost();
    else if (track(s, event)) schedule(s);
  };

  const pointerUp = (event: PointerInput) => {
    const s = sessionOf(event);
    if (s && track(s, event)) close('end');
  };

  const pointerCancel = (event: PointerInput) => {
    if (sessionOf(event)) cancel();
  };

  const onKey = (event: KeyboardEvent) => {
    const s = session;
    if (!s) return;
    if (event.type === 'keydown' && event.key === 'Escape') {
      event.preventDefault();
      return cancel();
    }
    const modifiers = readModifiers(event);
    if (sameModifiers(modifiers, s.modifiers)) return;
    s.modifiers = modifiers;
    schedule(s);
  };

  const remeasure = () => {
    if (!session) return;
    session.matrix = session.surface.getMatrix();
    schedule(session);
  };

  const start = (
    event: Press,
    { surface, startsAt, isHeld = false, pansAtEdges = true }: DragStart
  ) => {
    const { pointerId } = event;
    const target = event.currentTarget as Element;
    const view = viewOf(target);
    const matrix = surface.getMatrix();
    const pressedAt = clientPoint(event);
    const s: Session = {
      pointerId,
      target,
      view,
      surface,
      matrix,
      pressedAt,
      client: pressedAt,
      start: startsAt ?? screenToSurface(pressedAt, matrix),
      isOpen: false,
      hasMoved: false,
      isLost: false,
      pansAtEdges,
      modifiers: readModifiers(event),
      samples: [sampleOf(pressedAt)],
      raf: 0,
      cleanups: [],
    };
    session = s;
    if (capturesAt === 'press') tryCapture(target, pointerId);
    s.cleanups.push(
      listenForKeys(view, onKey),
      followPointer(
        target,
        { move: pointerMove, up: pointerUp, cancel: pointerCancel },
        hasOwnHandlers
      ),
      claimPointer(pointerId, { ...claim, cancel }),
      surface.subscribe(remeasure)
    );
    if (isHeld) open(s, event);
  };

  return {
    start,
    pointerMove,
    pointerUp,
    pointerCancel,
    remeasure,
    end,
    cancel,
    isLive: () => session !== null,
  };
}
