import { move } from 'frameable-core';
import { placeWithin } from 'frameable-core/internal';
import type { Frame, Modifiers, Point } from 'frameable-core';
import { ARROWS } from './defaults';
import { NO_MODIFIERS, isTypedWithAltGraph, shortcutKey } from './events';
import type { KeyInput } from './events';
import { alongSides, resizeWithin, rotateWithin } from './frameGeometry';
import type { FrameOptions } from './frameOptions';

type Direction = 1 | -1;

export type KeyIntent =
  | { kind: 'move' | 'resize'; toward: Point }
  | { kind: 'rotate'; direction: Direction };

const ROTATION_KEYS: Record<string, Direction> = { '[': -1, '{': -1, ']': 1, '}': 1 };

export function intentOf(event: KeyInput, { alt, meta, ctrl }: Modifiers): KeyIntent | null {
  const hasCommand = meta || ctrl;
  const toward = ARROWS[event.key];
  if (toward) return hasCommand ? null : { kind: alt ? 'resize' : 'move', toward };
  const direction = ROTATION_KEYS[shortcutKey(event)];
  return direction && hasCommand && !isTypedWithAltGraph(event)
    ? { kind: 'rotate', direction }
    : null;
}

function nextMultiple(value: number, step: number, direction: Direction): number {
  const ratio = value / step;
  const noise = 1e-6;
  return (direction > 0 ? Math.floor(ratio + noise) + 1 : Math.ceil(ratio - noise) - 1) * step;
}

function turned(frame: Frame, direction: Direction, isLarge: boolean, options: FrameOptions) {
  const { constraints, keyboardSteps: { angle = 1, largeAngle = 15 } = {} } = options;
  const step = isLarge ? 0 : (constraints?.rotationStep ?? 0);
  const to =
    step > 0
      ? nextMultiple(frame.rotation, step, direction)
      : frame.rotation + direction * (isLarge ? largeAngle : angle);
  return rotateWithin(frame, to, constraints, step);
}

export function frameAfterKey(
  intent: KeyIntent,
  frame: Frame,
  isLarge: boolean,
  options: FrameOptions
): Frame {
  if (intent.kind === 'rotate') return turned(frame, intent.direction, isLarge, options);
  const { constraints, keyboardSteps: { distance = 1, largeDistance = 10 } = {} } = options;
  const amount = isLarge ? largeDistance : distance;
  const step = { x: intent.toward.x * amount, y: intent.toward.y * amount };
  if (intent.kind === 'resize') {
    const limits = { ...constraints, flip: false };
    return resizeWithin(frame, 'se', alongSides(frame, step), limits, NO_MODIFIERS);
  }
  const axis = constraints?.axis;
  return placeWithin(move(frame, step, { axis }), constraints ?? {}, frame, axis);
}
