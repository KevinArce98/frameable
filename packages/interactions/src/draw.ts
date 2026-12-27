import { runSnappers, screenToSurface } from 'frameable-core';
import { framesEqual, placeWithin } from 'frameable-core/internal';
import type { Constraints, Frame, Guide, Matrix, Point } from 'frameable-core';
import { elementsInside, matchesAny } from './dom';
import { createDrag } from './drag';
import type { DragState } from './drag';
import {
  OWNED_ELEMENT,
  clientPoint,
  isMainPress,
  readModifiers,
  startsOnInteractive,
  startsOutside,
} from './events';
import type { PointerInput } from './events';
import { EMPTY_FRAME, resultAt } from './frameGeometry';
import type { Grip } from './frameGeometry';
import type { FrameOptions } from './frameOptions';
import { sameGuides, thresholdIn } from './snapping';
import { surfaceFor } from './surface';
import type { Host } from './surface';

export type DrawConstraints = Omit<Constraints, 'operations' | 'rotationStep' | 'axis' | 'flip'>;

export type DrawOptions = Pick<
  FrameOptions,
  'snap' | 'snapThreshold' | 'dragThreshold' | 'modifiers' | 'disabled' | 'interactiveSelector'
> & {
  onDraw: (frame: Frame) => void;
  constraints?: DrawConstraints | undefined;
  defaultSize?: { width: number; height: number } | undefined;
  sizeThreshold?: number | undefined;
};

export type DrawState = { isActive: boolean; frame: Frame | null; guides: Guide[] };

export type DrawInteractions = {
  pointerDownCapture: (event: PointerInput) => void;
  pointerMove: (event: PointerInput) => void;
  pointerUp: (event: PointerInput) => void;
  pointerCancel: (event: PointerInput) => void;
  cancel: () => void;
};

export const IDLE_DRAW: DrawState = { isActive: false, frame: null, guides: [] };

type PressedPlace = { matrix: Matrix; point: Point };

const ROUNDING = 1e-6;

function isOnControl(event: PointerInput, selector: string | false | undefined): boolean {
  return startsOnInteractive(event, selector) && !matchesAny(elementsInside(event), OWNED_ELEMENT);
}

function sameDrawing(a: DrawState, b: DrawState): boolean {
  const isSameFrame = a.frame && b.frame ? framesEqual(a.frame, b.frame) : a.frame === b.frame;
  return a.isActive === b.isActive && isSameFrame && sameGuides(a.guides, b.guides);
}

export function createDrawController({
  options,
  surface,
  setState,
  batch,
}: Host<DrawOptions, DrawState>): DrawInteractions {
  let state = IDLE_DRAW;
  let corner = EMPTY_FRAME;
  let pressedAt: Point = { x: 0, y: 0 };
  let isClick = true;

  const report = (next: DrawState) => {
    if (sameDrawing(state, next)) return;
    state = next;
    setState(next);
  };

  const drawingAt = (point: Point, { start, matrix, modifiers }: DragState): DrawState => {
    const { constraints, sizeThreshold = 0, ...others } = options();
    const grip: Grip = {
      kind: 'resize',
      handle: 'se',
      initial: corner,
      modifiers,
      start,
      startAngle: 0,
      matrix,
    };
    const { frame, guides } = resultAt(grip, point, {
      ...others,
      constraints: { ...constraints, flip: true },
    });
    const { frame: asked } = resultAt({ ...grip, start: pressedAt }, point, {
      modifiers: others.modifiers,
      constraints: { aspectRatio: constraints?.aspectRatio, flip: true },
    });
    const minLength = thresholdIn(matrix, sizeThreshold) - ROUNDING;
    const went = { x: Math.abs(point.x - pressedAt.x), y: Math.abs(point.y - pressedAt.y) };
    if (Math.max(went.x, went.y) >= minLength) isClick = false;
    const { x, y, width, height } = frame;
    const shortest = Math.min(asked.width, asked.height, width, height);
    const isShape = width > 0 && height > 0 && shortest >= minLength;
    return {
      isActive: true,
      frame: isShape ? { x, y, width, height, rotation: 0 } : null,
      guides,
    };
  };

  const drawDefault = () => {
    const { defaultSize, constraints = {}, onDraw } = options();
    if (!defaultSize) return;
    const frame = { ...corner, ...defaultSize };
    onDraw(placeWithin(frame, constraints, frame));
  };

  const drag = createDrag({
    batch,
    dragThreshold: () => options().dragThreshold,
    hasOwnHandlers: true,
    begin: () => report({ ...IDLE_DRAW, isActive: true }),
    update: drawing => {
      if (drawing.point) report(drawingAt(drawing.point, drawing));
    },
    finish: (phase, drawing) => {
      const { point } = drawing;
      const { frame } = phase === 'end' && point ? drawingAt(point, drawing) : IDLE_DRAW;
      report(IDLE_DRAW);
      if (frame) options().onDraw(frame);
      else if (phase === 'end' && isClick && !drawing.isLost) drawDefault();
    },
  });

  const cornerNear = (event: PointerInput, { matrix, point }: PressedPlace): Frame => {
    const { constraints, snap, snapThreshold, modifiers: modifiersEnabled } = options();
    const pressed = { ...EMPTY_FRAME, ...point };
    const modifiers = readModifiers(event);
    const bypassesSnap = modifiersEnabled !== false && (modifiers.meta || modifiers.ctrl);
    const snapped = runSnappers(pressed, bypassesSnap ? undefined : snap, {
      kind: 'move',
      threshold: thresholdIn(matrix, snapThreshold),
      source: 'pointer',
      modifiers,
      initial: pressed,
    });
    return placeWithin(snapped.frame, constraints ?? {}, snapped.frame);
  };

  const pointerDownCapture = (event: PointerInput) => {
    if (event.defaultPrevented || options().disabled) return;
    if (drag.isLive() && !event.isPrimary) return event.stopPropagation();
    if (!isMainPress(event) || startsOutside(event)) return;
    if (isOnControl(event, options().interactiveSelector)) return;
    event.preventDefault();
    event.stopPropagation();
    drag.cancel();
    const pressedSurface = surfaceFor(surface(), event.currentTarget as Element);
    const matrix = pressedSurface.getMatrix();
    pressedAt = screenToSurface(clientPoint(event), matrix);
    corner = cornerNear(event, { matrix, point: pressedAt });
    isClick = true;
    drag.start(event, { surface: pressedSurface, startsAt: corner });
  };

  return {
    pointerDownCapture,
    pointerMove: drag.pointerMove,
    pointerUp: drag.pointerUp,
    pointerCancel: drag.pointerCancel,
    cancel: drag.cancel,
  };
}
