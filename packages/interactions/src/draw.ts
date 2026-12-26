import { runSnappers, screenToSurface } from 'frameable-core';
import { placeWithin } from 'frameable-core/internal';
import type { Constraints, Frame, Guide } from 'frameable-core';
import { elementsInside, matchesAny } from './dom';
import {
  OWNED_ELEMENT,
  clientPoint,
  isMainPress,
  readModifiers,
  startsOnInteractive,
  startsOutside,
} from './events';
import type { PointerInput } from './events';
import { createFrameController } from './frame';
import { EMPTY_FRAME } from './frameGeometry';
import type { FrameOptions } from './frameOptions';
import { thresholdIn } from './snapping';
import { screenSurface, surfaceFor } from './surface';
import type { Host } from './surface';

export type DrawConstraints = Omit<Constraints, 'operations' | 'rotationStep' | 'axis' | 'flip'>;

export type DrawOptions = Pick<
  FrameOptions,
  'snap' | 'snapThreshold' | 'dragThreshold' | 'modifiers' | 'disabled' | 'interactiveSelector'
> & {
  onDraw: (frame: Frame) => void;
  constraints?: DrawConstraints | undefined;
  defaultSize?: { width: number; height: number } | undefined;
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

function isOnControl(event: PointerInput, selector: string | false | undefined): boolean {
  return startsOnInteractive(event, selector) && !matchesAny(elementsInside(event), OWNED_ELEMENT);
}

export function createDrawController({
  options,
  surface,
  setState,
  batch,
}: Host<DrawOptions, DrawState>): DrawInteractions {
  let corner = EMPTY_FRAME;
  let drawn: Frame | null = null;
  let hasDragged = false;
  let pressedSurface = screenSurface;

  const { pointerDown, pointerMove, pointerUp, pointerCancel, cancel, isLive } =
    createFrameController({
      options: () => ({
        ...options(),
        constraints: { ...options().constraints, flip: true },
        frame: corner,
        onChange: ({ x, y, width, height }) => {
          drawn = width > 0 && height > 0 ? { x, y, width, height, rotation: 0 } : null;
        },
        onTransaction: ({ phase }) => {
          hasDragged = true;
          if (phase === 'end' && drawn) options().onDraw(drawn);
        },
      }),
      surface: () => pressedSurface,
      batch,
      setState: ({ transaction, guides }) => {
        setState({ isActive: transaction !== null, frame: transaction ? drawn : null, guides });
      },
    });

  const cornerAt = (event: PointerInput): Frame => {
    const { constraints, snap, snapThreshold, modifiers: modifiersEnabled } = options();
    const matrix = pressedSurface.getMatrix();
    const pressed = { ...EMPTY_FRAME, ...screenToSurface(clientPoint(event), matrix) };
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
    if (isLive() && !event.isPrimary) return event.stopPropagation();
    if (!isMainPress(event) || startsOutside(event)) return;
    if (isOnControl(event, options().interactiveSelector)) return;
    cancel();
    pressedSurface = surfaceFor(surface(), event.currentTarget as Element);
    corner = cornerAt(event);
    drawn = null;
    hasDragged = false;
    pointerDown('resize', event, 'se', corner);
  };

  const drawDefault = () => {
    const { defaultSize, constraints = {}, onDraw } = options();
    if (!defaultSize) return;
    const frame = { ...corner, ...defaultSize };
    onDraw(placeWithin(frame, constraints, frame));
  };

  const release = (event: PointerInput) => {
    const wasPressed = isLive();
    pointerUp(event);
    if (wasPressed && !isLive() && !hasDragged) drawDefault();
  };

  return { pointerDownCapture, pointerMove, pointerUp: release, pointerCancel, cancel };
}
