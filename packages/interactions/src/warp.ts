import { CORNERS, moveCorner } from 'frameable-core';
import type {
  Corner,
  Frame,
  Modifiers,
  Point,
  TransactionPhase,
  Warp,
  WarpTransaction,
} from 'frameable-core';
import { ARROWS } from './defaults';
import { focusQuietly } from './dom';
import { createDrag, travelOf } from './drag';
import { evenIfItThrows } from './evenIfItThrows';
import { NO_MODIFIERS, hasCommandKey, isMainPress, readModifiers, startsOutside } from './events';
import type { KeyInput, PointerInput } from './events';
import type { KeyboardSteps } from './frameOptions';
import { surfaceHolding } from './surface';
import type { Host } from './surface';
import { nextTransactionId } from './transactionId';

export type WarpOptions = {
  frame: Frame;
  warp?: Warp | undefined;
  onChange: (warp: Warp) => void;
  onTransaction?: ((transaction: WarpTransaction) => void) | undefined;
  dragThreshold?: number | undefined;
  disabled?: boolean | undefined;
  keyboardSteps?: Pick<KeyboardSteps, 'distance' | 'largeDistance'> | undefined;
};

export type WarpInteractions = {
  pointerDown: (corner: Corner, event: PointerInput) => void;
  keyDown: (corner: Corner, event: KeyInput) => void;
  transform: (changes: Warp) => void;
  reset: () => void;
  cancel: () => void;
};

type Session = Pick<WarpTransaction, 'id' | 'corner' | 'initial' | 'source'> & { written: Warp };

export const CORNER_LABELS: Record<Corner, string> = {
  nw: 'Top left corner',
  ne: 'Top right corner',
  se: 'Bottom right corner',
  sw: 'Bottom left corner',
};

export function describeWarp({ phase, corner, initial, warp }: WarpTransaction): string | null {
  if (!corner) return null;
  const label = CORNER_LABELS[corner];
  if (phase === 'cancel') return `${label} is back where it was`;
  const { x = 0, y = 0 } = warp[corner] ?? {};
  const { x: initialX = 0, y: initialY = 0 } = initial[corner] ?? {};
  if (phase !== 'end' || (x === initialX && y === initialY)) return null;
  return `${label} moved, x ${Math.round(x * 100)}%, y ${Math.round(y * 100)}%`;
}

const NO_WARP: Warp = {};

function sameWarp(a: Warp, b: Warp): boolean {
  return CORNERS.every(corner => {
    const { x = 0, y = 0 } = a[corner] ?? {};
    const other = b[corner] ?? { x: 0, y: 0 };
    return Math.abs(x - other.x) < 1e-9 && Math.abs(y - other.y) < 1e-9;
  });
}

function finiteCornersOf(warp: Warp): Warp {
  return Object.fromEntries(
    Object.entries(warp).filter(
      ([, offset]) => Number.isFinite(offset?.x) && Number.isFinite(offset?.y)
    )
  );
}

export function createWarpController({
  options,
  surface,
  setState: setTransaction,
  batch,
}: Host<WarpOptions, WarpTransaction | null>): WarpInteractions {
  let session: Session | null = null;

  const open = (source: Session['source'], corner?: Corner): Session => ({
    id: nextTransactionId(),
    ...(corner ? { corner } : {}),
    initial: options().warp ?? NO_WARP,
    written: options().warp ?? NO_WARP,
    source,
  });

  const emit = (s: Session, phase: TransactionPhase, warp: Warp, modifiers: Modifiers) => {
    const { id, corner, initial, source } = s;
    const transaction: WarpTransaction = {
      id,
      ...(corner ? { corner } : {}),
      initial,
      source,
      kind: 'warp',
      phase,
      warp,
      modifiers,
    };
    if (s.source === 'pointer') setTransaction(session === s ? transaction : null);
    options().onTransaction?.(transaction);
  };

  const warpAt = ({ corner, initial }: Session, delta: Point | null): Warp =>
    delta && corner ? moveCorner(options().frame, initial, corner, delta) : initial;

  const changeAtOnce = (s: Session, warp: Warp, modifiers: Modifiers) => {
    if (sameWarp(warp, s.initial)) return;
    emit(s, 'start', s.initial, modifiers);
    options().onChange(warp);
    emit(s, 'update', warp, modifiers);
    emit(s, 'end', warp, modifiers);
  };

  const drag = createDrag({
    batch,
    dragThreshold: () => options().dragThreshold,
    begin: ({ modifiers }) => {
      if (!session) return;
      session.initial = session.written = options().warp ?? NO_WARP;
      emit(session, 'start', session.initial, modifiers);
    },
    update: state => {
      const s = session;
      if (!s) return;
      const warp = warpAt(s, travelOf(state));
      if (sameWarp(warp, s.written)) return;
      s.written = warp;
      options().onChange(warp);
      if (session === s) emit(s, 'update', warp, state.modifiers);
    },
    finish: (phase, state) => {
      const s = session;
      const travel = travelOf(state);
      session = null;
      if (!s || !travel) return;
      const warp = phase === 'end' ? warpAt(s, travel) : s.initial;
      const settle = () => {
        if (!sameWarp(warp, s.written)) options().onChange(warp);
      };
      evenIfItThrows(settle, () => emit(s, phase, warp, state.modifiers));
    },
  });

  const pointerDown = (corner: Corner, event: PointerInput) => {
    if (options().disabled || (drag.isLive() && !event.isPrimary)) return;
    if (!isMainPress(event) || startsOutside(event)) return;
    event.preventDefault();
    event.stopPropagation();
    drag.end();
    focusQuietly(event.currentTarget);
    session = open('pointer', corner);
    drag.start(event, { surface: surfaceHolding(surface(), event.currentTarget as Element) });
  };

  const keyDown = (corner: Corner, event: KeyInput) => {
    const arrow = ARROWS[event.key];
    if (!arrow || event.defaultPrevented || hasCommandKey(event)) return;
    if (options().disabled || drag.isLive()) return;
    event.preventDefault();
    const modifiers = readModifiers(event);
    const { distance = 1, largeDistance = 10 } = options().keyboardSteps ?? {};
    const amount = modifiers.shift ? largeDistance : distance;
    const s = open('keyboard', corner);
    changeAtOnce(s, warpAt(s, { x: arrow.x * amount, y: arrow.y * amount }), modifiers);
  };

  const changeFromCode = (changeOf: (warp: Warp) => Warp) => {
    if (options().disabled || drag.isLive()) return;
    const s = open('programmatic');
    changeAtOnce(s, changeOf(s.initial), NO_MODIFIERS);
  };

  const transform = (changes: Warp) =>
    changeFromCode(warp => ({ ...warp, ...finiteCornersOf(changes) }));

  const reset = () => changeFromCode(() => NO_WARP);

  return { pointerDown, keyDown, transform, reset, cancel: drag.cancel };
}
