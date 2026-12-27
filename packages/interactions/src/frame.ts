import { center, constrain, frameDelta, groupBounds, pointerAngle } from 'frameable-core';
import { framesEqual, overlapsAny } from 'frameable-core/internal';
import type {
  Frame,
  Guide,
  Handle,
  Modifiers,
  Operation,
  Point,
  PointSample,
  Transaction,
  TransactionPhase,
  TransactionSource,
} from 'frameable-core';
import { focusQuietly, viewOf } from './dom';
import { createDrag } from './drag';
import type { DragState } from './drag';
import { evenIfItThrows } from './evenIfItThrows';
import {
  EDITABLE,
  KEYS_ATTRIBUTE,
  NO_MODIFIERS,
  distance,
  isMainPress,
  listenForKeys,
  readModifiers,
  startsOnInteractive,
  startsOutside,
} from './events';
import type { FocusInput, KeyInput, PointerInput } from './events';
import {
  allowed,
  allowedOperations,
  kindOfChange,
  resultAt,
  startingFrame,
  withOptionalFieldsOf,
} from './frameGeometry';
import type { Grip } from './frameGeometry';
import { frameAfterKey, intentOf } from './frameKeyboard';
import type { FrameOptions } from './frameOptions';
import { createHold, delayFor } from './hold';
import type { Press } from './hold';
import { planGlide, startGlide } from './inertia';
import { createPendingWrite } from './pendingWrite';
import { sameGuides, thresholdIn } from './snapping';
import { surfaceHolding } from './surface';
import type { Host } from './surface';
import { nextTransactionId } from './transactionId';

export type TransformOptions = { constrain?: boolean | undefined };

export type Transform = (changes: Partial<Frame>, options?: TransformOptions) => void;

export type FrameState = { transaction: Transaction | null; guides: Guide[] };

export type FrameInteractions = {
  pointerDown: (kind: Operation, event: PointerInput, handle?: Handle) => boolean;
  pointerMove: (event: PointerInput) => void;
  pointerUp: (event: PointerInput) => void;
  pointerCancel: (event: PointerInput) => void;
  keyDown: (event: KeyInput) => void;
  blur: (event: FocusInput) => void;
  transform: Transform;
  cancel: () => void;
  interrupt: () => void;
};

type GlideStep = { offset: Point; frame: Frame };

type SessionBase = {
  id: string;
  kind: Operation;
  handle?: Handle;
  initial: Frame;
  modifiers: Modifiers;
};

type Pressed = { kind: Operation; handle?: Handle; view: Window };

type PointerSession = Grip &
  Pressed & {
    id: string;
    source: 'pointer';
    written: Frame;
    point: Point | null;
    isDuplicating: boolean;
    stopGlide: (() => void) | null;
  };

type KeyboardSession = SessionBase & {
  source: 'keyboard';
  view: Window;
  written: Frame;
  frame: Frame;
  renderedFrame: Frame;
  heldKey: string | null;
  stopListening: () => void;
};

type UnheardSession = Omit<KeyboardSession, 'stopListening'>;

type Session = PointerSession | KeyboardSession;

export const IDLE_FRAME: FrameState = { transaction: null, guides: [] };

function keyboardSession(
  kind: Operation,
  frame: Frame,
  modifiers: Modifiers,
  view: Window,
  heldKey: string | null = null
): UnheardSession {
  return {
    view,
    id: nextTransactionId(),
    kind,
    source: 'keyboard',
    initial: frame,
    frame,
    renderedFrame: frame,
    modifiers,
    heldKey,
    written: frame,
  };
}

function reached({ start, point, hasMoved, matrix, modifiers }: DragState) {
  return { start, matrix, modifiers, point: hasMoved ? point : null };
}

function transactionOf(
  s: SessionBase & { source: TransactionSource },
  phase: TransactionPhase,
  frame: Frame
): Transaction {
  return {
    id: s.id,
    kind: s.kind,
    phase,
    ...(s.handle ? { handle: s.handle } : {}),
    initial: s.initial,
    frame,
    delta: frameDelta(s.initial, frame),
    modifiers: s.modifiers,
    source: s.source,
  } as Transaction;
}

function kindAtEnd({ kind, initial }: KeyboardSession, frame: Frame): Operation {
  return framesEqual(initial, frame) ? kind : kindOfChange(frameDelta(initial, frame));
}

function isTypedOnFrame({ defaultPrevented, target, currentTarget }: KeyInput): boolean {
  return (
    !defaultPrevented && target === currentTarget && !(currentTarget as Element).matches(EDITABLE)
  );
}

export function createFrameController({
  options,
  surface,
  setState,
  batch,
}: Host<FrameOptions, FrameState>): FrameInteractions {
  let session: Session | null = null;
  let pressed: Pressed | null = null;
  let isClosing = false;
  let cancelledKey: string | null = null;
  let { guides, transaction: reported } = IDLE_FRAME;
  const pendingWrite = createPendingWrite<Frame, Frame>();
  const hold = createHold();

  const write = (frame: Frame) => {
    const target = options();
    pendingWrite.remember(target.frame, frame);
    target.onChange(frame);
  };

  const latestFrame = (): Frame => {
    const target = options();
    if (session?.source === 'keyboard' && session.renderedFrame === target.frame)
      return session.frame;
    return pendingWrite.read(target.frame) ?? target.frame;
  };

  const report = (transaction: Transaction | null, nextGuides = guides) => {
    const hasNewGuides = !sameGuides(nextGuides, guides);
    if (hasNewGuides) guides = nextGuides;
    reported = transaction;
    setState({ transaction, guides });
    if (hasNewGuides) options().onGuidesChange?.(guides);
  };

  const emit = (transaction: Transaction) => options().onTransaction?.(transaction);

  const pointerTransaction = (
    s: PointerSession,
    phase: TransactionPhase,
    frame: Frame
  ): Transaction => {
    const { onDuplicate, modifiers } = options();
    const duplicates =
      s.kind === 'move' &&
      phase !== 'cancel' &&
      s.modifiers.alt &&
      modifiers !== false &&
      onDuplicate !== undefined &&
      !framesEqual(s.initial, frame);
    return { ...transactionOf(s, phase, frame), ...(duplicates ? { duplicate: true } : {}) };
  };

  const begin = (s: Session) => {
    session = s;
    const transaction = transactionOf(s, 'start', s.initial);
    report(transaction);
    emit(transaction);
  };

  const open = (s: UnheardSession) =>
    begin({ ...s, stopListening: listenForKeys(s.view, onWindowKey) });

  const beginDrag = (state: DragState) => {
    if (!pressed) return;
    const initial = startingFrame(pressed.kind, latestFrame(), options().constraints);
    begin({
      ...pressed,
      ...reached(state),
      id: nextTransactionId(),
      source: 'pointer',
      initial,
      startAngle: pointerAngle(center(initial), state.start),
      written: initial,
      isDuplicating: false,
      stopGlide: null,
    });
  };

  const update = (s: PointerSession) => {
    if (!s.point) return;
    const result = resultAt(s, s.point, options());
    const transaction = pointerTransaction(s, 'update', result.frame);
    const isDuplicating = transaction.duplicate === true;
    const hasMoved = !framesEqual(result.frame, s.written);
    const hasNews =
      hasMoved || isDuplicating !== s.isDuplicating || !sameGuides(result.guides, guides);
    if (!hasNews) return;
    s.isDuplicating = isDuplicating;
    s.written = result.frame;
    if (hasMoved) write(result.frame);
    if (session !== s) return;
    report(transaction, result.guides);
    emit(transaction);
  };

  const lastFrameOf = (s: Session): Frame => {
    if (s.source === 'keyboard') return s.frame;
    return s.point ? resultAt(s, s.point, options()).frame : s.initial;
  };

  const finish = (phase: 'end' | 'cancel') => {
    const s = session;
    if (!s) return;
    session = null;
    if (s.source === 'pointer') s.stopGlide?.();
    else s.stopListening();
    const frame = phase === 'end' ? lastFrameOf(s) : s.initial;
    const settle = () => {
      isClosing = true;
      if (!framesEqual(frame, s.written)) write(frame);
    };
    evenIfItThrows(settle, () => {
      isClosing = false;
      const transaction =
        s.source === 'pointer'
          ? pointerTransaction(s, phase, frame)
          : transactionOf({ ...s, kind: kindAtEnd(s, frame) }, phase, frame);
      const duplicate = () => {
        if (transaction.duplicate) options().onDuplicate?.(transaction);
      };
      evenIfItThrows(
        () => report(null, []),
        () => evenIfItThrows(duplicate, () => emit(transaction))
      );
    });
  };

  const isGliding = () => session?.source === 'pointer' && session.stopGlide !== null;

  const isHoldingKey = () => session?.source === 'keyboard' && session.heldKey !== null;

  const stop = (phase: 'end' | 'cancel') => {
    hold.cancel();
    drag.cancel();
    finish(phase);
  };

  const cancel = () => {
    if (session?.source === 'keyboard') cancelledKey = session.heldKey;
    stop('cancel');
  };

  const interrupt = () => stop(isGliding() || isHoldingKey() ? 'end' : 'cancel');

  const leapsOverObstacle = (s: PointerSession, from: GlideStep, to: GlideStep) => {
    const { constraints, snapThreshold } = options();
    const slack = 2 * thresholdIn(s.matrix, snapThreshold);
    const isLeap = distance(from.frame, to.frame) > distance(from.offset, to.offset) + slack;
    const swept = groupBounds([from.frame, to.frame]);
    return isLeap && swept !== null && overlapsAny(swept, constraints?.obstacles ?? []);
  };

  const glide = (s: PointerSession, samples: readonly PointSample[]): boolean => {
    const { point, view } = s;
    const path = s.kind === 'move' ? planGlide(samples, s.matrix, options().inertia) : null;
    if (!point || !path) return false;
    const frameAt = ({ x, y }: Point) =>
      resultAt(s, { x: point.x + x, y: point.y + y }, options()).frame;
    const resting = frameAt(path.offset);
    let last = { offset: { x: 0, y: 0 }, frame: frameAt({ x: 0, y: 0 }) };
    if (framesEqual(last.frame, resting)) return false;
    const stopMoving = startGlide(path, {
      view,
      batch,
      onStep: (offset, isLast) => {
        const next = { offset, frame: frameAt(offset) };
        if (leapsOverObstacle(s, last, next)) return finish('end');
        last = next;
        s.point = { x: point.x + offset.x, y: point.y + offset.y };
        if (isLast || framesEqual(next.frame, resting)) finish('end');
        else update(s);
      },
      onPress: () => finish('end'),
    });
    const stopListening = listenForKeys(view, onWindowKey);
    s.stopGlide = () => {
      stopMoving();
      stopListening();
    };
    return true;
  };

  const onWindowKey = (event: KeyboardEvent) => {
    if (event.type === 'keydown' && event.key === 'Escape') {
      event.preventDefault();
      finish('cancel');
    } else if (event.type === 'keyup' && isHoldingKey()) finish('end');
  };

  const drag = createDrag({
    batch,
    dragThreshold: () => options().dragThreshold,
    hasOwnHandlers: true,
    claim: { transaction: () => reported },
    begin: beginDrag,
    update: state => {
      if (session?.source === 'pointer') update(Object.assign(session, reached(state)));
    },
    finish: (phase, state) => {
      if (session?.source !== 'pointer') return;
      const s = Object.assign(session, reached(state));
      const glides = phase === 'end' && !state.isLost && glide(s, state.samples);
      if (!glides) finish(phase);
    },
  });

  const press = (kind: Operation, event: Press, isHeld: boolean, handle?: Handle) => {
    hold.cancel();
    drag.end();
    finish('end');
    const target = event.currentTarget as Element;
    const frameElement =
      kind === 'move' ? target : target.closest(`[${KEYS_ATTRIBUTE}], [data-frameable="move"]`);
    focusQuietly(frameElement);
    pressed = { kind, ...(handle ? { handle } : {}), view: viewOf(target) };
    drag.start(event, {
      isHeld,
      surface: surfaceHolding(surface(), frameElement ?? target),
      pansAtEdges: kind !== 'rotate',
    });
  };

  const pointerDown = (kind: Operation, event: PointerInput, handle?: Handle): boolean => {
    const { disabled, constraints, interactiveSelector, pressDelay } = options();
    if ((drag.isLive() || hold.isWaiting()) && !event.isPrimary) return false;
    if (disabled || !isMainPress(event) || !allowed(constraints, kind)) return false;
    if (startsOutside(event)) return false;
    if (kind === 'move' && startsOnInteractive(event, interactiveSelector)) return false;
    event.stopPropagation();
    const delay = kind === 'move' ? delayFor(event, pressDelay) : 0;
    if (delay > 0) {
      hold.wait(event, delay, held => press(kind, held, true));
      return true;
    }
    event.preventDefault();
    press(kind, event, false, handle);
    return true;
  };

  const changeAtOnce = (s: SessionBase & { source: TransactionSource }, frame: Frame) => {
    emit(transactionOf(s, 'start', s.initial));
    write(frame);
    emit(transactionOf(s, 'update', frame));
    emit(transactionOf(s, 'end', frame));
  };

  const transform: Transform = (requested, { constrain: isConstrained = false } = {}) => {
    const changes = Object.fromEntries(
      Object.entries(requested).filter(
        ([, value]) => typeof value === 'boolean' || Number.isFinite(value)
      )
    ) as Partial<Frame>;
    const live = session;
    const { disabled, constraints } = options();
    if (disabled || isClosing || live?.source === 'pointer') return;
    const current = latestFrame();
    const initial = withOptionalFieldsOf({ ...current, ...changes }, current);
    const frame = isConstrained
      ? constrain(initial, changes, constraints)
      : { ...initial, ...changes };
    if (framesEqual(initial, frame)) return;
    if (live?.source === 'keyboard') finish('end');
    const kind = kindOfChange(frameDelta(initial, frame));
    changeAtOnce(
      { id: nextTransactionId(), kind, source: 'programmatic', initial, modifiers: NO_MODIFIERS },
      frame
    );
  };

  const changeFromKeyboard = (
    { key, currentTarget }: KeyInput,
    kind: Operation,
    next: Frame,
    modifiers: Modifiers
  ) => {
    const current = latestFrame();
    if (framesEqual(current, next)) return;
    if (!session)
      open(keyboardSession(kind, current, modifiers, viewOf(currentTarget as Element), key));
    const live = session;
    if (live?.source !== 'keyboard') return;
    const s = {
      ...live,
      kind,
      modifiers,
      frame: next,
      written: next,
      renderedFrame: options().frame,
    };
    session = s;
    write(next);
    if (session !== s) return;
    const transaction = transactionOf(s, 'update', next);
    report(transaction);
    emit(transaction);
  };

  const toggleWithEnter = (event: KeyInput, modifiers: Modifiers) => {
    const live = session;
    const kind = live?.kind ?? allowedOperations(options().constraints?.operations)[0];
    if (!kind) return;
    event.preventDefault();
    if (event.repeat) return;
    if (live) {
      session = { ...live, modifiers };
      finish('end');
      return;
    }
    const view = viewOf(event.currentTarget as Element);
    open(keyboardSession(kind, latestFrame(), modifiers, view));
  };

  const endHeldKeyBefore = ({ key, repeat }: KeyInput) => {
    if (session?.source !== 'keyboard' || session.heldKey === null) return;
    const repeatsHeldKey = repeat && session.heldKey === key;
    if (!repeatsHeldKey && key !== 'Escape') finish('end');
  };

  const changeWithKey = (event: KeyInput, modifiers: Modifiers) => {
    const intent = intentOf(event, modifiers);
    if (!intent) return;
    const target = options();
    const isAllowed = allowed(target.constraints, intent.kind);
    if (isAllowed || intent.kind !== 'move') event.preventDefault();
    if (!isAllowed) return;
    const isLarge = target.modifiers !== false && modifiers.shift;
    const next = frameAfterKey(intent, latestFrame(), isLarge, target);
    changeFromKeyboard(event, intent.kind, next, modifiers);
  };

  const keyDown = (event: KeyInput) => {
    if (!isTypedOnFrame(event) || options().disabled) return;
    if (drag.isLive() || session?.source === 'pointer') return;
    if (event.repeat && event.key === cancelledKey) return event.preventDefault();
    cancelledKey = null;
    endHeldKeyBefore(event);
    const modifiers = readModifiers(event);
    if (event.key === 'Enter') toggleWithEnter(event, modifiers);
    else if (event.key !== 'Escape') changeWithKey(event, modifiers);
    else if (session) {
      event.preventDefault();
      finish('cancel');
    }
  };

  const blur = (event: FocusInput) => {
    if (event.target === event.currentTarget && session?.source === 'keyboard') finish('end');
  };

  return {
    pointerDown,
    pointerMove: drag.pointerMove,
    pointerUp: drag.pointerUp,
    pointerCancel: drag.pointerCancel,
    keyDown,
    blur,
    transform,
    cancel,
    interrupt,
  };
}
