import { center, frameDelta } from 'frameable-core';
import { framesEqual } from 'frameable-core/internal';
import type {
  AnyTransaction,
  Frame,
  SelectionTransaction,
  Transaction,
  TransactionKind,
} from 'frameable-core';
import { describeSort } from './sortable';
import { describeWarp } from './warp';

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

function isMirroredBetween(initial: Frame, frame: Frame): boolean {
  const { flipX, flipY } = frameDelta(initial, frame);
  return flipX !== undefined || flipY !== undefined;
}

function describeChanges(initial: Frame, frame: Frame, hasMoved: boolean): string {
  const kinds: TransactionKind[] = hasMoved ? ['move', 'resize', 'rotate'] : ['resize', 'rotate'];
  return kinds
    .filter(kind => describeUpdate(kind, initial) !== describeUpdate(kind, frame))
    .map(kind => describeEnd(kind, frame))
    .join('. ');
}

function centerHasMoved(initial: Frame, frame: Frame): boolean {
  const from = center(initial);
  const to = center(frame);
  return Math.hypot(to.x - from.x, to.y - from.y) >= 0.5;
}

function describeResult({ kind, source, initial, frame }: Transaction): string {
  if (kind === 'pinch') return describeChanges(initial, frame, centerHasMoved(initial, frame));
  const result =
    (source === 'keyboard' && describeChanges(initial, frame, true)) || describeEnd(kind, frame);
  return isMirroredBetween(initial, frame) ? `${result}, flipped` : result;
}

const KEYBOARD_START: Partial<Record<TransactionKind, string>> = {
  move: 'Moving. Use the arrow keys, Enter to confirm, Escape to cancel.',
  resize: 'Resizing. Use Alt and the arrow keys, Enter to confirm, Escape to cancel.',
  rotate:
    'Rotating. Use Command or Control and the bracket keys, Enter to confirm, Escape to cancel.',
};

function describeSelection({ phase, initial, selected }: SelectionTransaction): string | null {
  const isUnchanged =
    initial.length === selected.length && initial.every((id, index) => id === selected[index]);
  if (phase !== 'end' || isUnchanged) return null;
  return selected.length === 0 ? 'Nothing selected' : `${selected.length} selected`;
}

export function describeTransaction(transaction: AnyTransaction): string | null {
  if (transaction.kind === 'sort') return describeSort(transaction);
  if (transaction.kind === 'warp') return describeWarp(transaction);
  if (transaction.kind === 'select') return describeSelection(transaction);
  return describeFrame(transaction);
}

function describeFrame(transaction: Transaction): string | null {
  const { kind, phase, source, initial, frame } = transaction;
  if (source === 'programmatic') return null;
  if (phase === 'cancel') return 'Canceled';
  if (phase === 'end' && framesEqual(initial, frame))
    return source === 'keyboard' ? 'No change' : null;
  if (phase === 'end') return describeResult(transaction) || null;
  if (kind === 'pinch' && phase === 'start') return '';
  if (source !== 'keyboard') return null;
  return phase === 'start' ? (KEYBOARD_START[kind] ?? null) : describeUpdate(kind, frame);
}

export function distinctFrom(renderedText: string, message: string): string {
  return message && message === renderedText ? message + NO_BREAK_SPACE : message;
}
