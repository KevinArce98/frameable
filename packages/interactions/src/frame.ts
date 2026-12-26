import {
  addSample,
  center,
  constrain,
  frameDelta,
  groupBounds,
  localToSurface,
  mirroredHandle,
  move,
  pointerAngle,
  resize,
  rotate,
  screenToSurface,
  skew,
} from 'frameable-core';
import { framesEqual, overlapsAny, placeWithin } from 'frameable-core/internal';
import type {
  Axis,
  Constraints,
  Frame,
  Guide,
  Handle,
  Matrix,
  Modifiers,
  Operation,
  Point,
  PointSample,
  SkewHandle,
  Snapper,
  SnapResult,
  Transaction,
  TransactionPhase,
  TransactionSource,
} from 'frameable-core';
import { onNextFrame } from './batch';
import { swallowClickAfter } from './clicks';
import { focusQuietly, viewOf } from './dom';
import { startEdgePan } from './edgePan';
import {
  EDITABLE,
  KEYS_ATTRIBUTE,
  NO_MODIFIERS,
  clientPoint,
  distance,
  isHovering,
  isMainPress,
  readModifiers,
  sameModifiers,
  startsOnInteractive,
  startsOutside,
  tryCapture,
  tryRelease,
} from './events';
import type { FocusInput, KeyInput, PointerInput } from './events';
import { createHold, delayFor } from './hold';
import type { Press } from './hold';
import { planGlide, startGlide } from './inertia';
import type { Inertia } from './inertia';
import { createPendingWrite } from './pendingWrite';
import { evenIfItThrows } from './evenIfItThrows';
import { claimPointer } from './pointerClaims';
import { followStrayPointer } from './strayPointer';
import { crossAxisOf, sameGuides, snapWithin, thresholdIn } from './snapping';
import type { Host, SurfaceHandle } from './surface';
import { nextTransactionId } from './transactionId';

export type KeyboardSteps = {
  distance?: number | undefined;
  largeDistance?: number | undefined;
  angle?: number | undefined;
  largeAngle?: number | undefined;
};

export type FrameOptions = {
  frame: Frame;
  onChange: (frame: Frame) => void;
  onTransaction?: ((transaction: Transaction) => void) | undefined;
  constraints?: Constraints | undefined;
  snap?: Snapper | Snapper[] | undefined;
  snapThreshold?: number | undefined;
  dragThreshold?: number | undefined;
  pressDelay?: number | undefined;
  disabled?: boolean | undefined;
  interactiveSelector?: string | false | undefined;
  modifiers?: boolean | undefined;
  keyboardSteps?: KeyboardSteps | undefined;
  onDuplicate?: ((transaction: Transaction) => void) | undefined;
  inertia?: Inertia | undefined;
};

export type TransformOptions = { constrain?: boolean | undefined };

export type Transform = (changes: Partial<Frame>, options?: TransformOptions) => void;

export type FrameState = { transaction: Transaction | null; guides: Guide[] };

export type FrameInteractions = {
  pointerDown: (kind: Operation, event: PointerInput, handle?: Handle, start?: Point) => boolean;
  pointerMove: (event: PointerInput) => void;
  pointerUp: (event: PointerInput) => void;
  pointerCancel: (event: PointerInput) => void;
  keyDown: (event: KeyInput) => void;
  blur: (event: FocusInput) => void;
  transform: Transform;
  cancel: () => void;
  isLive: () => boolean;
};

type GlideStep = { offset: Point; frame: Frame };

type SessionBase = {
  id: string;
  kind: Operation;
  handle?: Handle;
  initial: Frame;
  modifiers: Modifiers;
};

type SessionProgress = { view: Window; isOpen: boolean; written: Frame };

type PointerSession = SessionBase &
  SessionProgress & {
    source: 'pointer';
    pointerId: number;
    target: Element;
    surface: SurfaceHandle;
    matrix: Matrix;
    startScreen: Point;
    lastScreen: Point;
    start: Point;
    startAngle: number;
    point: Point | null;
    isDuplicating: boolean;
    raf: number;
    samples: PointSample[];
    stopGlide: (() => void) | null;
    stopEdgePan: () => void;
    stopFollowing: () => void;
    releaseClaim: () => void;
    unsubscribe: () => void;
  };

type KeyboardSession = SessionBase &
  SessionProgress & {
    heldKey: string | null;
    source: 'keyboard';
    frame: Frame;
    renderedFrame: Frame;
  };

type Session = PointerSession | KeyboardSession;

export const EMPTY_FRAME: Frame = { x: 0, y: 0, width: 0, height: 0, rotation: 0 };

export const IDLE_FRAME: FrameState = { transaction: null, guides: [] };

const ROTATION_KEYS: Record<string, 1 | -1> = { '[': -1, '{': -1, ']': 1, '}': 1 };

const ALL_OPERATIONS: readonly Operation[] = ['move', 'resize', 'rotate', 'skew'];

const UNSKEWED = { skewX: 0, skewY: 0 };
const UNFLIPPED = { flipX: false, flipY: false };

export function withOptionalFieldsOf(source: Frame, frame: Frame): Frame {
  const { skewX, skewY, flipX, flipY } = source;
  return {
    ...(skewX === undefined && skewY === undefined ? {} : UNSKEWED),
    ...(flipX === undefined && flipY === undefined ? {} : UNFLIPPED),
    ...frame,
  };
}

function startingFrame(kind: Operation, frame: Frame, constraints: Constraints | undefined): Frame {
  if (kind === 'skew') return { ...UNSKEWED, ...frame };
  return kind === 'resize' && constraints?.flip ? { ...UNFLIPPED, ...frame } : frame;
}

function keyboardSession(
  kind: Operation,
  frame: Frame,
  modifiers: Modifiers,
  view: Window,
  heldKey: string | null = null
): KeyboardSession {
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
    isOpen: false,
    written: frame,
  };
}

const RESIZED_FIELDS = ['width', 'height', 'flipX', 'flipY'];

export function kindOfChange(delta: Partial<Frame>): Operation {
  if (RESIZED_FIELDS.some(field => field in delta)) return 'resize';
  if ('rotation' in delta) return 'rotate';
  return 'skewX' in delta || 'skewY' in delta ? 'skew' : 'move';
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

function lockedRatioFor(
  { width, height }: Frame,
  constraints: Constraints | undefined,
  modifiers: Modifiers
): number | undefined {
  const { aspectRatio } = constraints ?? {};
  const current = width === 0 && height === 0 ? 1 : width / height;
  const preserved = modifiers.shift || aspectRatio === 'preserve' ? current : 0;
  const ratio = typeof aspectRatio === 'number' ? aspectRatio : preserved;
  return ratio > 0 && ratio < Infinity ? ratio : undefined;
}

function resizeWithin(
  frame: Frame,
  handle: Handle,
  delta: Point,
  constraints: Constraints | undefined,
  modifiers: Modifiers
): Frame {
  return resize(frame, {
    ...constraints,
    handle,
    delta,
    aspectRatio: lockedRatioFor(frame, constraints, modifiers),
    fromCenter: modifiers.alt,
  });
}

function rotateWithin(
  frame: Frame,
  to: number,
  constraints: Constraints | undefined,
  step?: number
): Frame {
  return rotate(frame, { ...constraints, to, ...(step === undefined ? {} : { step }) });
}

function nextMultiple(value: number, step: number, direction: number): number {
  const ratio = value / step;
  const noise = 1e-6;
  return (direction > 0 ? Math.floor(ratio + noise) + 1 : Math.ceil(ratio - noise) - 1) * step;
}

function allowed(constraints: Constraints | undefined, operation: Operation): boolean {
  return !constraints?.operations || constraints.operations.includes(operation);
}

export function allowedOperations(
  allowList: { includes(operation: Operation): boolean } | undefined
): readonly Operation[] {
  return allowList === undefined
    ? ALL_OPERATIONS
    : ALL_OPERATIONS.filter(operation => allowList.includes(operation));
}

function dominantAxis({ x, y }: Point): Axis {
  return Math.abs(x) >= Math.abs(y) ? 'x' : 'y';
}

function alongSides(frame: Frame, local: Point): Point {
  const origin = center(frame);
  const { x, y } = localToSurface(frame, local);
  return { x: x - origin.x, y: y - origin.y };
}

function resultAt(s: PointerSession, point: Point, options: FrameOptions): SnapResult {
  const { constraints, snap, snapThreshold, modifiers: modifiersEnabled = true } = options;
  const modifiers = modifiersEnabled ? s.modifiers : NO_MODIFIERS;
  const delta = { x: point.x - s.start.x, y: point.y - s.start.y };
  const moveAxis = constraints?.axis ?? (modifiers.shift ? dominantAxis(delta) : undefined);
  let frame: Frame;
  let lockedRatio: number | undefined;
  if (s.kind === 'move') {
    const moved = move(s.initial, delta, { axis: moveAxis });
    frame = placeWithin(moved, constraints ?? {}, s.initial, moveAxis);
  } else if (s.kind === 'resize' && s.handle) {
    lockedRatio = lockedRatioFor(s.initial, constraints, modifiers);
    frame = resizeWithin(s.initial, s.handle, delta, constraints, modifiers);
  } else if (s.kind === 'skew') {
    frame = skew(s.initial, {
      ...constraints,
      handle: s.handle as SkewHandle,
      delta,
      fromCenter: modifiers.alt,
      ...(modifiers.shift ? { step: 15 } : {}),
    });
  } else {
    const to = s.initial.rotation + pointerAngle(center(s.initial), point) - s.startAngle;
    const step = modifiers.shift ? 15 : constraints?.rotationStep;
    frame = rotateWithin(s.initial, to, constraints, step);
  }
  const { handle, kind, initial } = s;
  return snapWithin(frame, {
    snap,
    constraints,
    lockedAxis: kind === 'move' ? crossAxisOf(moveAxis) : undefined,
    ctx: {
      kind,
      ...(handle ? { handle: mirroredHandle(handle, initial, frame) } : {}),
      threshold: thresholdIn(s.matrix, snapThreshold),
      source: 'pointer',
      modifiers,
      initial,
      ...(lockedRatio === undefined ? {} : { aspectRatio: lockedRatio }),
    },
  });
}

export function createFrameController({
  options,
  surface,
  setState,
  batch,
}: Host<FrameOptions, FrameState>): FrameInteractions {
  let session: Session | null = null;
  let isClosing = false;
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
    guides = sameGuides(nextGuides, guides) ? guides : nextGuides;
    reported = transaction;
    setState({ transaction, guides });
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

  const listen = (s: Session) => {
    session = s;
    s.view.addEventListener('keydown', onWindowKey);
    s.view.addEventListener('keyup', onWindowKey);
  };

  const begin = (s: Session) => {
    s.isOpen = true;
    const transaction = transactionOf(s, 'start', s.initial);
    report(transaction);
    emit(transaction);
  };

  const open = (s: KeyboardSession) => {
    listen(s);
    begin(s);
  };

  const flush = () => {
    const s = session;
    if (s?.source !== 'pointer' || !s.point) return;
    if (s.raf) s.view.cancelAnimationFrame(s.raf);
    s.raf = 0;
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

  const schedule = (s: PointerSession) => {
    if (s.point && !s.raf) s.raf = onNextFrame(s.view, flush, batch);
  };

  const finish = (phase: 'end' | 'cancel') => {
    const s = session;
    if (!s) return;
    session = null;
    s.view.removeEventListener('keydown', onWindowKey);
    s.view.removeEventListener('keyup', onWindowKey);
    if (s.source === 'pointer') {
      if (s.raf) s.view.cancelAnimationFrame(s.raf);
      s.stopEdgePan();
      s.stopFollowing();
      s.releaseClaim();
      s.stopGlide?.();
      s.unsubscribe();
      tryRelease(s.target, s.pointerId);
    }
    if (!s.isOpen) return;
    let frame = s.initial;
    if (phase === 'end' && s.source === 'keyboard') frame = s.frame;
    if (phase === 'end' && s.source === 'pointer' && s.point)
      frame = resultAt(s, s.point, options()).frame;
    const settle = () => {
      isClosing = true;
      if (!framesEqual(frame, s.written)) write(frame);
    };
    evenIfItThrows(settle, () => {
      isClosing = false;
      report(null, []);
      const transaction =
        s.source === 'pointer'
          ? pointerTransaction(s, phase, frame)
          : transactionOf(s, phase, frame);
      const duplicate = () => {
        if (transaction.duplicate) options().onDuplicate?.(transaction);
      };
      evenIfItThrows(duplicate, () => emit(transaction));
    });
  };

  const isGliding = () => session?.source === 'pointer' && session.stopGlide !== null;

  const isHoldingKey = () => session?.source === 'keyboard' && session.heldKey !== null;

  const cancel = () => {
    hold.cancel();
    finish(isGliding() || isHoldingKey() ? 'end' : 'cancel');
  };

  const leapsOverObstacle = (s: PointerSession, from: GlideStep, to: GlideStep) => {
    const { constraints, snapThreshold } = options();
    const slack = 2 * thresholdIn(s.matrix, snapThreshold);
    const isLeap = distance(from.frame, to.frame) > distance(from.offset, to.offset) + slack;
    const swept = groupBounds([from.frame, to.frame]);
    return isLeap && swept !== null && overlapsAny(swept, constraints?.obstacles ?? []);
  };

  const glide = (s: PointerSession): boolean => {
    const { point } = s;
    const path = s.kind === 'move' ? planGlide(s.samples, s.matrix, options().inertia) : null;
    if (!point || !path) return false;
    const frameAt = ({ x, y }: Point) =>
      resultAt(s, { x: point.x + x, y: point.y + y }, options()).frame;
    const resting = frameAt(path.offset);
    let last = { offset: { x: 0, y: 0 }, frame: frameAt({ x: 0, y: 0 }) };
    if (framesEqual(last.frame, resting)) return false;
    if (s.raf) s.view.cancelAnimationFrame(s.raf);
    s.stopEdgePan();
    s.stopGlide = startGlide(path, {
      view: s.view,
      batch,
      onStep: (offset, isLast) => {
        const next = { offset, frame: frameAt(offset) };
        if (leapsOverObstacle(s, last, next)) return finish('end');
        last = next;
        s.point = { x: point.x + offset.x, y: point.y + offset.y };
        if (isLast || framesEqual(next.frame, resting)) finish('end');
        else flush();
      },
      onPress: () => finish('end'),
    });
    return true;
  };

  const onWindowKey = (event: KeyboardEvent) => {
    const s = session;
    if (!s) return;
    if (event.type === 'keydown' && event.key === 'Escape') {
      event.preventDefault();
      return finish('cancel');
    }
    if (event.type === 'keyup' && isHoldingKey()) return finish('end');
    if (isGliding()) return;
    const modifiers = readModifiers(event);
    if (
      s.source !== 'pointer' ||
      options().modifiers === false ||
      sameModifiers(modifiers, s.modifiers)
    )
      return;
    s.modifiers = modifiers;
    schedule(s);
  };

  const moveUnderPointer = (s: PointerSession, matrix: Matrix) => {
    s.matrix = matrix;
    if (s.point && !s.stopGlide) s.point = screenToSurface(s.lastScreen, matrix);
  };

  const followSurface = () => {
    const s = session;
    if (s?.source !== 'pointer') return;
    moveUnderPointer(s, s.surface.getMatrix());
    if (!s.stopGlide) schedule(s);
  };

  const followPan = (s: PointerSession) => (matrix: Matrix) => {
    if (session !== s) return;
    moveUnderPointer(s, matrix);
    flush();
  };

  const press = (kind: Operation, event: Press, handle?: Handle, pressedAt?: Point) => {
    hold.cancel();
    const live = session;
    const target = event.currentTarget as Element;
    const { pointerId } = event;
    if (live?.source === 'pointer') finish('end');
    const initial = startingFrame(kind, latestFrame(), options().constraints);
    if (live?.source === 'keyboard') finish('end');
    const currentSurface = surface();
    const matrix = currentSurface.getMatrix();
    const startScreen = clientPoint(event);
    const start = pressedAt ?? screenToSurface(startScreen, matrix);
    tryCapture(target, pointerId);
    const focusTarget =
      kind === 'move' ? target : target.closest(`[${KEYS_ATTRIBUTE}], [data-frameable="move"]`);
    focusQuietly(focusTarget);
    listen({
      view: viewOf(target),
      id: nextTransactionId(),
      kind,
      source: 'pointer',
      ...(handle ? { handle } : {}),
      pointerId,
      target,
      initial,
      surface: currentSurface,
      matrix,
      startScreen,
      lastScreen: startScreen,
      start,
      startAngle: pointerAngle(center(initial), start),
      point: null,
      isDuplicating: false,
      isOpen: false,
      written: initial,
      modifiers: readModifiers(event),
      raf: 0,
      samples: [{ ...startScreen, time: performance.now() }],
      stopGlide: null,
      stopEdgePan: () => undefined,
      stopFollowing: followStrayPointer(target, pointerId, {
        move: pointerMove,
        up: pointerUp,
        cancel: pointerCancel,
      }),
      releaseClaim: claimPointer(pointerId, {
        cancel: () => finish('cancel'),
        transaction: () => reported,
      }),
      unsubscribe: currentSurface.subscribe(followSurface),
    });
  };

  const startFromLatestFrame = (s: PointerSession) => {
    s.initial = startingFrame(s.kind, latestFrame(), options().constraints);
    s.written = s.initial;
    s.startAngle = pointerAngle(center(s.initial), s.start);
  };

  const openPress = (s: PointerSession, event: Press) => {
    if (s.kind !== 'rotate')
      s.stopEdgePan = startEdgePan(s.surface, {
        start: s.startScreen,
        client: () => s.lastScreen,
        follow: followPan(s),
        batch,
      });
    swallowClickAfter(event, s.target);
    startFromLatestFrame(s);
    begin(s);
  };

  const pointerDown = (
    kind: Operation,
    event: PointerInput,
    handle?: Handle,
    pressedAt?: Point
  ): boolean => {
    const { disabled, constraints, interactiveSelector, pressDelay } = options();
    const live = session;
    if (live?.source === 'pointer' && live.stopGlide) return false;
    if ((live?.source === 'pointer' || hold.isWaiting()) && !event.isPrimary) return false;
    if (disabled || !isMainPress(event) || !allowed(constraints, kind)) return false;
    if (startsOutside(event)) return false;
    if (kind === 'move' && startsOnInteractive(event, interactiveSelector)) return false;
    event.stopPropagation();
    const delay = kind === 'move' ? delayFor(event, pressDelay) : 0;
    if (delay > 0) {
      hold.wait(event, delay, held => {
        press(kind, held);
        if (session?.source === 'pointer') openPress(session, held);
      });
      return true;
    }
    event.preventDefault();
    press(kind, event, handle, pressedAt);
    return true;
  };

  const track = (event: PointerInput): PointerSession | null => {
    const s = session;
    if (s?.source !== 'pointer' || s.stopGlide || event.pointerId !== s.pointerId) return null;
    const { dragThreshold = 3 } = options();
    s.modifiers = readModifiers(event);
    s.lastScreen = clientPoint(event);
    s.samples = addSample(s.samples, { ...s.lastScreen, time: performance.now() });
    const traveled = distance(s.startScreen, s.lastScreen);
    const hasMoved = traveled > 0 && (s.isOpen || traveled >= dragThreshold);
    if (s.point || hasMoved) s.point = screenToSurface(s.lastScreen, s.matrix);
    if (s.isOpen || !s.point) return s;
    openPress(s, event);
    return session === s ? s : null;
  };

  const pointerMove = (event: PointerInput) => {
    const live = session;
    if (live?.source === 'pointer' && live.pointerId === event.pointerId && isHovering(event)) {
      if (!live.stopGlide) finish('end');
      return;
    }
    const s = track(event);
    if (s) schedule(s);
  };

  const pointerUp = (event: PointerInput) => {
    const s = track(event);
    if (s && !glide(s)) finish('end');
  };

  const pointerCancel = (event: PointerInput) => {
    if (session?.source !== 'pointer' || session.stopGlide) return;
    if (event.pointerId === session.pointerId) cancel();
  };

  const changeAtOnce = (s: SessionBase & { source: TransactionSource }, frame: Frame) => {
    emit(transactionOf(s, 'start', s.initial));
    write(frame);
    emit(transactionOf(s, 'update', frame));
    emit(transactionOf(s, 'end', frame));
  };

  const transform: Transform = (changes, { constrain: isConstrained = false } = {}) => {
    const live = session;
    const { disabled, constraints } = options();
    if (disabled || isClosing || (live?.source === 'pointer' && live.isOpen)) return;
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

  const keyDown = (event: KeyInput) => {
    const host = event.currentTarget as Element;
    if (event.defaultPrevented || event.target !== host || host.matches(EDITABLE)) return;
    const {
      disabled,
      constraints,
      modifiers: modifiersEnabled = true,
      keyboardSteps: { distance: step = 1, largeDistance = 10, angle = 1, largeAngle = 15 } = {},
    } = options();
    if (disabled || session?.source === 'pointer') return;
    const repeatsHeldKey =
      event.repeat && session?.source === 'keyboard' && session.heldKey === event.key;
    if (isHoldingKey() && !repeatsHeldKey && event.key !== 'Escape') finish('end');
    const live = session;
    const modifiers = readModifiers(event);
    if (event.key === 'Enter') {
      const kind = live?.kind ?? allowedOperations(constraints?.operations)[0];
      if (!kind) return;
      event.preventDefault();
      if (event.repeat) return;
      if (live) {
        session = { ...live, modifiers };
        finish('end');
      } else open(keyboardSession(kind, latestFrame(), modifiers, viewOf(host)));
      return;
    }
    if (live && event.key === 'Escape') {
      event.preventDefault();
      finish('cancel');
      return;
    }
    const frame = latestFrame();
    const largeStep = modifiersEnabled && modifiers.shift;
    const amount = largeStep ? largeDistance : step;
    const arrows: Record<string, Point> = {
      ArrowLeft: { x: -amount, y: 0 },
      ArrowRight: { x: amount, y: 0 },
      ArrowUp: { x: 0, y: -amount },
      ArrowDown: { x: 0, y: amount },
    };
    const arrow = arrows[event.key];
    if (arrow) {
      event.preventDefault();
      const kind = modifiers.alt ? 'resize' : 'move';
      if (!allowed(constraints, kind)) return;
      const next = modifiers.alt
        ? resizeWithin(
            frame,
            'se',
            alongSides(frame, arrow),
            { ...constraints, flip: false },
            NO_MODIFIERS
          )
        : placeWithin(
            move(frame, arrow, { axis: constraints?.axis }),
            constraints ?? {},
            frame,
            constraints?.axis
          );
      changeFromKeyboard(event, kind, next, modifiers);
      return;
    }
    const direction = ROTATION_KEYS[event.key];
    if (direction && (modifiers.meta || modifiers.ctrl)) {
      event.preventDefault();
      if (!allowed(constraints, 'rotate')) return;
      const rotationStep = largeStep ? 0 : (constraints?.rotationStep ?? 0);
      const to =
        rotationStep > 0
          ? nextMultiple(frame.rotation, rotationStep, direction)
          : frame.rotation + direction * (largeStep ? largeAngle : angle);
      changeFromKeyboard(
        event,
        'rotate',
        rotateWithin(frame, to, constraints, rotationStep),
        modifiers
      );
    }
  };

  const blur = (event: FocusInput) => {
    if (event.target === event.currentTarget && session?.source === 'keyboard') finish('end');
  };

  return {
    pointerDown,
    pointerMove,
    pointerUp,
    pointerCancel,
    keyDown,
    blur,
    transform,
    cancel,
    isLive: () => session !== null,
  };
}
