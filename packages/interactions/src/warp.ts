import { moveCorner } from 'frameable-core';
import type { Corner, Frame, Modifiers, Point, TransactionPhase, Warp } from 'frameable-core';
import { createDrag } from './drag';
import type { DragState } from './drag';
import { hasCommandKey, isMainPress, readModifiers, startsOutside } from './events';
import type { KeyInput, PointerInput } from './events';
import type { Host } from './surface';

export type WarpTransaction = {
  id: string;
  kind: 'warp';
  phase: TransactionPhase;
  corner: Corner;
  initial: Warp;
  warp: Warp;
  modifiers: Modifiers;
  source: 'pointer' | 'keyboard';
};

export type WarpOptions = {
  frame: Frame;
  warp?: Warp | undefined;
  onChange: (warp: Warp) => void;
  onTransaction?: ((transaction: WarpTransaction) => void) | undefined;
  dragThreshold?: number | undefined;
  disabled?: boolean | undefined;
};

export type WarpInteractions = {
  pointerDown: (corner: Corner, event: PointerInput) => void;
  keyDown: (corner: Corner, event: KeyInput) => void;
  cancel: () => void;
};

type Session = Pick<WarpTransaction, 'id' | 'corner' | 'initial' | 'source'>;

export const CORNER_LABELS: Record<Corner, string> = {
  nw: 'Top left corner',
  ne: 'Top right corner',
  se: 'Bottom right corner',
  sw: 'Bottom left corner',
};

const NO_WARP: Warp = {};

export function describeWarp({ phase, corner, initial, warp }: WarpTransaction): string | null {
  const label = CORNER_LABELS[corner];
  if (phase === 'cancel') return `${label} is back where it was`;
  const { x = 0, y = 0 } = warp[corner] ?? {};
  const { x: initialX = 0, y: initialY = 0 } = initial[corner] ?? {};
  if (phase !== 'end' || (x === initialX && y === initialY)) return null;
  return `${label} moved, x ${Math.round(x * 100)}%, y ${Math.round(y * 100)}%`;
}

const ARROWS: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

let warpCounter = 0;

export function createWarpController({
  options,
  surface,
  setState: setTransaction,
}: Host<WarpOptions, WarpTransaction | null>): WarpInteractions {
  let session: Session | null = null;

  const open = (corner: Corner, source: Session['source']): Session => ({
    id: `w${(warpCounter += 1)}`,
    corner,
    initial: options().warp ?? NO_WARP,
    source,
  });

  const emit = (s: Session, phase: TransactionPhase, warp: Warp, modifiers: Modifiers) => {
    const transaction: WarpTransaction = { ...s, kind: 'warp', phase, warp, modifiers };
    if (s.source === 'pointer') setTransaction(session === s ? transaction : null);
    options().onTransaction?.(transaction);
  };

  const warpAt = ({ corner, initial }: Session, delta: Point | null): Warp =>
    delta ? moveCorner(options().frame, initial, corner, delta) : initial;

  const drag = createDrag({
    surface,
    dragThreshold: () => options().dragThreshold,
    update: ({ delta, modifiers }: DragState) => {
      const s = session;
      if (!s) return;
      const warp = warpAt(s, delta);
      options().onChange(warp);
      if (session === s) emit(s, 'update', warp, modifiers);
    },
    finish: (phase, { delta, modifiers }) => {
      const s = session;
      if (!s) return;
      session = null;
      const warp = phase === 'end' ? warpAt(s, delta) : s.initial;
      if (delta) options().onChange(warp);
      emit(s, phase, warp, modifiers);
    },
  });

  const pointerDown = (corner: Corner, event: PointerInput) => {
    if (options().disabled || drag.isLive()) return;
    if (!isMainPress(event) || startsOutside(event)) return;
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget;
    if (target instanceof HTMLElement) target.focus({ preventScroll: true });
    session = open(corner, 'pointer');
    drag.start(event);
    emit(session, 'start', session.initial, readModifiers(event));
  };

  const keyDown = (corner: Corner, event: KeyInput) => {
    const arrow = ARROWS[event.key];
    if (!arrow || hasCommandKey(event) || options().disabled || drag.isLive()) return;
    event.preventDefault();
    const modifiers = readModifiers(event);
    const amount = modifiers.shift ? 10 : 1;
    const s = open(corner, 'keyboard');
    const warp = warpAt(s, { x: arrow.x * amount, y: arrow.y * amount });
    emit(s, 'start', s.initial, modifiers);
    options().onChange(warp);
    emit(s, 'update', warp, modifiers);
    emit(s, 'end', warp, modifiers);
  };

  return { pointerDown, keyDown, cancel: drag.cancel };
}
