import { framesEqual } from 'frameable-core';
import type { Frame, Transaction, TransactionKind } from 'frameable-core';

export const VISUALLY_HIDDEN = {
  position: 'absolute',
  width: 1,
  height: 1,
  margin: -1,
  padding: 0,
  border: 0,
  overflow: 'hidden',
  clipPath: 'inset(50%)',
  whiteSpace: 'nowrap',
} as const;

const NO_BREAK_SPACE = '\u00a0';

function describeSkew({ skewX = 0, skewY = 0 }: Frame): string {
  return `x ${Math.round(skewX)}, y ${Math.round(skewY)} degrees`;
}

function describeUpdate(kind: TransactionKind, frame: Frame): string {
  if (kind === 'move') return `x ${Math.round(frame.x)}, y ${Math.round(frame.y)}`;
  if (kind === 'rotate') {
    const degrees = Math.round(frame.rotation);
    return `${degrees} ${Math.abs(degrees) === 1 ? 'degree' : 'degrees'}`;
  }
  if (kind === 'skew') return describeSkew(frame);
  return `${Math.round(frame.width)} by ${Math.round(frame.height)}`;
}

function describeEnd(kind: TransactionKind, frame: Frame): string {
  if (kind === 'move') return `Moved to ${Math.round(frame.x)}, ${Math.round(frame.y)}`;
  if (kind === 'rotate') return `Rotated to ${describeUpdate(kind, frame)}`;
  if (kind === 'skew') return `Skewed to ${describeUpdate(kind, frame)}`;
  return `Resized to ${describeUpdate(kind, frame)}`;
}

export function describeTransaction(transaction: Transaction): string | null {
  const { kind, phase, source, initial, frame } = transaction;
  if (source === 'programmatic') return null;
  if (phase === 'cancel') return 'Canceled';
  if (phase === 'end') return framesEqual(initial, frame) ? null : describeEnd(kind, frame);
  if (kind === 'pinch' && phase === 'start') return '';
  if (source !== 'keyboard') return null;
  return phase === 'start'
    ? 'Moving. Use the arrow keys, Enter to confirm, Escape to cancel.'
    : describeUpdate(kind, frame);
}

export function distinctFrom(renderedText: string, message: string): string {
  return message && message === renderedText ? message + NO_BREAK_SPACE : message;
}
