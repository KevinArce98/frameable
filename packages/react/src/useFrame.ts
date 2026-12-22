'use client';
import {
  applyBounds,
  center,
  frameDelta,
  move,
  pointerAngle,
  resize,
  rotate,
  runSnappers,
  satisfiesConstraints,
  screenToSurface,
} from 'frameable-core';
import type {
  Constraints,
  Frame,
  Guide,
  Handle,
  Matrix,
  Modifiers,
  Operation,
  Point,
  Snapper,
  Transaction,
  TransactionSource,
} from 'frameable-core';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react';
import { useSurface } from './Surface';
import { useLatest } from './useLatest';

export type UseFrameOptions = {
  frame: Frame;
  onChange: (frame: Frame) => void;
  onTransaction?: (transaction: Transaction) => void;
  constraints?: Constraints;
  snap?: Snapper | Snapper[];
  snapThreshold?: number;
  disabled?: boolean;
  interactiveSelector?: string | false;
  modifiers?: boolean;
  label?: string;
};

export type PointerProps = {
  onPointerDown: (event: PointerEvent<Element>) => void;
  onPointerMove: (event: PointerEvent<Element>) => void;
  onPointerUp: (event: PointerEvent<Element>) => void;
  onPointerCancel: (event: PointerEvent<Element>) => void;
  style: CSSProperties;
  'data-frameable': Operation;
  'data-frameable-handle'?: Handle;
};

export type KeyboardProps = {
  tabIndex: number;
  role: string;
  'aria-label': string;
  'aria-roledescription': string;
  onKeyDown: (event: KeyboardEvent<Element>) => void;
};

export type UseFrameResult = {
  frame: Frame;
  isActive: boolean;
  transaction: Transaction | null;
  guides: Guide[];
  operations: readonly Operation[];
  cancel: () => void;
  getDragProps: () => PointerProps;
  getHandleProps: (handle: Handle) => PointerProps;
  getRotateProps: () => PointerProps;
  getKeyboardProps: () => KeyboardProps;
};

export type FrameController = Omit<UseFrameResult, 'frame'> & { frame: Frame | null };

type Session = {
  id: string;
  kind: Operation;
  handle?: Handle;
  pointerId: number;
  target: Element;
  initial: Frame;
  matrix: Matrix;
  startScreen: Point;
  start: Point;
  startAngle: number;
  point: Point | null;
  modifiers: Modifiers;
  raf: number;
};

export const DEFAULT_INTERACTIVE =
  'input, textarea, select, button, a, [contenteditable]:not([contenteditable="false"]), [data-frameable-ignore]';

const ROTATION_KEYS: Record<string, 1 | -1> = { '[': -1, '{': -1, ']': 1, '}': 1 };

const ALL_OPERATIONS: readonly Operation[] = ['move', 'resize', 'rotate'];

let transactionCounter = 0;

function nextId(): string {
  transactionCounter += 1;
  return `t${transactionCounter}`;
}

export function readModifiers(event: {
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
}): Modifiers {
  return { shift: event.shiftKey, alt: event.altKey, meta: event.metaKey, ctrl: event.ctrlKey };
}

export function startsOnInteractive(
  event: PointerEvent<Element>,
  selector: string | false = DEFAULT_INTERACTIVE
): boolean {
  const { currentTarget } = event;
  const target = event.target as Element;
  if (!selector || target === currentTarget) return false;
  const match = target.closest(selector);
  return match !== null && (match === currentTarget || !match.contains(currentTarget));
}

function track(s: Session, event: PointerEvent<Element>): void {
  const { x, y } = s.startScreen;
  s.modifiers = readModifiers(event);
  if (s.point || event.clientX !== x || event.clientY !== y)
    s.point = screenToSurface({ x: event.clientX, y: event.clientY }, s.matrix);
}

function resizeWithin(
  frame: Frame,
  handle: Handle,
  delta: Point,
  constraints: Constraints | undefined,
  modifiers?: Modifiers
): Frame {
  const { aspectRatio, ...limits } = constraints ?? {};
  return resize(frame, {
    ...limits,
    handle,
    delta,
    preserveAspect: modifiers?.shift || aspectRatio === 'preserve',
    ...(typeof aspectRatio === 'number' ? { aspectRatio } : {}),
    fromCenter: modifiers?.alt ?? false,
  });
}

function nextMultiple(value: number, step: number, direction: number): number {
  const ratio = value / step;
  const noise = 1e-6;
  return (direction > 0 ? Math.floor(ratio + noise) + 1 : Math.ceil(ratio - noise) - 1) * step;
}

function allowed(constraints: Constraints | undefined, operation: Operation): boolean {
  return !constraints?.operations || constraints.operations.includes(operation);
}

export function useFrame(options: UseFrameOptions): UseFrameResult {
  const surface = useSurface();
  const latest = useLatest(options);

  const session = useRef<Session | null>(null);
  const [transaction, setTransaction] = useState<Transaction | null>(null);
  const [guides, setGuides] = useState<Guide[]>([]);

  const emit = useCallback(
    (t: Transaction) => {
      latest.current.onTransaction?.(t);
    },
    [latest]
  );

  const compute = useCallback(
    (s: Session, point: Point): { frame: Frame; guides: Guide[] } => {
      const {
        constraints,
        snap,
        snapThreshold,
        modifiers: modifiersEnabled = true,
      } = latest.current;
      const mods = modifiersEnabled
        ? s.modifiers
        : { shift: false, alt: false, meta: false, ctrl: false };
      const delta = { x: point.x - s.start.x, y: point.y - s.start.y };
      let frame: Frame;
      let lockedRatio: number | undefined;
      if (s.kind === 'move') {
        frame = applyBounds(move(s.initial, delta, { axisLock: mods.shift }), constraints?.bounds);
      } else if (s.kind === 'resize' && s.handle) {
        const { width, height } = s.initial;
        const ratio = constraints?.aspectRatio;
        if (typeof ratio === 'number') lockedRatio = ratio;
        else if ((mods.shift || ratio === 'preserve') && width > 0 && height > 0)
          lockedRatio = width / height;
        frame = resizeWithin(s.initial, s.handle, delta, constraints, mods);
      } else {
        const to = s.initial.rotation + pointerAngle(center(s.initial), point) - s.startAngle;
        const step = mods.shift ? 15 : constraints?.rotationStep;
        frame = rotate(s.initial, step === undefined ? { to } : { to, step });
      }
      const scale = Math.hypot(s.matrix.a, s.matrix.b) || 1;
      const snapped = runSnappers(frame, snap, {
        kind: s.kind,
        ...(s.handle ? { handle: s.handle } : {}),
        threshold: (snapThreshold ?? 4) / scale,
        source: 'pointer',
        modifiers: mods,
        initial: s.initial,
      });
      if (snapped.frame === frame || s.kind === 'rotate') return snapped;
      return satisfiesConstraints(snapped.frame, constraints, lockedRatio)
        ? snapped
        : { frame, guides: [] };
    },
    [latest]
  );

  const flush = useCallback(() => {
    const s = session.current;
    if (!s || !s.point) return;
    s.raf = 0;
    const result = compute(s, s.point);
    const t: Transaction = {
      id: s.id,
      kind: s.kind,
      phase: 'update',
      ...(s.handle ? { handle: s.handle } : {}),
      initial: s.initial,
      frame: result.frame,
      delta: frameDelta(s.initial, result.frame),
      modifiers: s.modifiers,
      source: 'pointer',
    };
    latest.current.onChange(result.frame);
    setTransaction(t);
    setGuides(result.guides);
    emit(t);
  }, [compute, emit, latest]);

  const schedule = useCallback(
    (s: Session) => {
      if (s.point && !s.raf) s.raf = requestAnimationFrame(flush);
    },
    [flush]
  );

  const finish = useCallback(
    (phase: 'end' | 'cancel') => {
      const s = session.current;
      if (!s) return;
      if (s.raf) cancelAnimationFrame(s.raf);
      session.current = null;
      const frame = phase === 'cancel' || !s.point ? s.initial : compute(s, s.point).frame;
      latest.current.onChange(frame);
      const t: Transaction = {
        id: s.id,
        kind: s.kind,
        phase,
        ...(s.handle ? { handle: s.handle } : {}),
        initial: s.initial,
        frame,
        delta: frameDelta(s.initial, frame),
        modifiers: s.modifiers,
        source: 'pointer',
      };
      try {
        s.target.releasePointerCapture(s.pointerId);
      } catch {
        void 0;
      }
      setTransaction(null);
      setGuides([]);
      emit(t);
    },
    [compute, emit, latest]
  );

  const begin = useCallback(
    (kind: Operation, event: PointerEvent<Element>, handle?: Handle) => {
      const { disabled, constraints, frame, interactiveSelector } = latest.current;
      if (disabled || session.current || event.button !== 0 || !allowed(constraints, kind)) return;
      if (kind === 'move' && startsOnInteractive(event, interactiveSelector)) return;
      event.preventDefault();
      event.stopPropagation();
      const matrix = surface.getMatrix();
      const startScreen = { x: event.clientX, y: event.clientY };
      const start = screenToSurface(startScreen, matrix);
      const modifiers = readModifiers(event);
      event.currentTarget.setPointerCapture(event.pointerId);
      const focusTarget =
        kind === 'move'
          ? event.currentTarget
          : event.currentTarget.closest('[data-frameable="move"]');
      if (focusTarget instanceof HTMLElement && focusTarget.tabIndex >= 0)
        focusTarget.focus({ preventScroll: true });
      const s: Session = {
        id: nextId(),
        kind,
        ...(handle ? { handle } : {}),
        pointerId: event.pointerId,
        target: event.currentTarget,
        initial: frame,
        matrix,
        startScreen,
        start,
        startAngle: pointerAngle(center(frame), start),
        point: null,
        modifiers,
        raf: 0,
      };
      session.current = s;
      const t: Transaction = {
        id: s.id,
        kind,
        phase: 'start',
        ...(handle ? { handle } : {}),
        initial: frame,
        frame,
        delta: {},
        modifiers,
        source: 'pointer',
      };
      setTransaction(t);
      emit(t);
    },
    [emit, latest, surface]
  );

  const onPointerMove = useCallback(
    (event: PointerEvent<Element>) => {
      const s = session.current;
      if (!s || event.pointerId !== s.pointerId) return;
      track(s, event);
      schedule(s);
    },
    [schedule]
  );

  const onPointerUp = useCallback(
    (event: PointerEvent<Element>) => {
      const s = session.current;
      if (!s || event.pointerId !== s.pointerId) return;
      track(s, event);
      finish('end');
    },
    [finish]
  );

  const onPointerCancel = useCallback(
    (event: PointerEvent<Element>) => {
      const s = session.current;
      if (!s || event.pointerId !== s.pointerId) return;
      finish('cancel');
    },
    [finish]
  );

  const active = transaction !== null;
  useEffect(() => {
    if (!active) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      const s = session.current;
      if (!s) return;
      if (event.type === 'keydown' && event.key === 'Escape') return finish('cancel');
      const modifiers = readModifiers(event);
      if (
        latest.current.modifiers === false ||
        (modifiers.shift === s.modifiers.shift && modifiers.alt === s.modifiers.alt)
      )
        return;
      s.modifiers = modifiers;
      schedule(s);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
    };
  }, [active, finish, latest, schedule]);

  const disabled = Boolean(options.disabled);
  useEffect(() => () => finish('cancel'), [disabled, finish]);

  const pointerProps = useCallback(
    (kind: Operation, handle?: Handle): PointerProps => ({
      onPointerDown: event => begin(kind, event, handle),
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      style: { touchAction: 'none' },
      'data-frameable': kind,
      ...(handle ? { 'data-frameable-handle': handle } : {}),
    }),
    [begin, onPointerMove, onPointerUp, onPointerCancel]
  );

  const getDragProps = useCallback(() => pointerProps('move'), [pointerProps]);
  const getHandleProps = useCallback(
    (handle: Handle) => pointerProps('resize', handle),
    [pointerProps]
  );
  const getRotateProps = useCallback(() => pointerProps('rotate'), [pointerProps]);

  const keyboardTransaction = useCallback(
    (kind: Operation, next: Frame, modifiers: Modifiers) => {
      const { frame } = latest.current;
      const id = nextId();
      const source: TransactionSource = 'keyboard';
      const base = { id, kind, initial: frame, modifiers, source };
      emit({ ...base, phase: 'start', frame, delta: {} });
      latest.current.onChange(next);
      emit({ ...base, phase: 'update', frame: next, delta: frameDelta(frame, next) });
      emit({ ...base, phase: 'end', frame: next, delta: frameDelta(frame, next) });
    },
    [emit, latest]
  );

  const onKeyDown = useCallback(
    (event: KeyboardEvent<Element>) => {
      if (event.target !== event.currentTarget) return;
      const { disabled, frame, constraints } = latest.current;
      if (disabled || session.current) return;
      const modifiers = readModifiers(event);
      const amount = modifiers.shift ? 10 : 1;
      const arrows: Record<string, Point> = {
        ArrowLeft: { x: -amount, y: 0 },
        ArrowRight: { x: amount, y: 0 },
        ArrowUp: { x: 0, y: -amount },
        ArrowDown: { x: 0, y: amount },
      };
      const arrow = arrows[event.key];
      if (arrow) {
        event.preventDefault();
        if (modifiers.alt) {
          if (!allowed(constraints, 'resize')) return;
          const next = resizeWithin(frame, 'se', arrow, constraints);
          keyboardTransaction('resize', next, modifiers);
        } else {
          if (!allowed(constraints, 'move')) return;
          const next = applyBounds(move(frame, arrow), constraints?.bounds);
          keyboardTransaction('move', next, modifiers);
        }
        return;
      }
      const direction = ROTATION_KEYS[event.key];
      if (direction && (modifiers.meta || modifiers.ctrl)) {
        if (!allowed(constraints, 'rotate')) return;
        event.preventDefault();
        const step = constraints?.rotationStep ?? 0;
        const to =
          step > 0 && !modifiers.shift
            ? nextMultiple(frame.rotation, step, direction)
            : frame.rotation + direction * (modifiers.shift ? 15 : 1);
        keyboardTransaction('rotate', rotate(frame, { to }), modifiers);
      }
    },
    [keyboardTransaction, latest]
  );

  const getKeyboardProps = useCallback(
    (): KeyboardProps => ({
      tabIndex: 0,
      role: 'group',
      'aria-label': options.label ?? 'Frame',
      'aria-roledescription': 'movable frame',
      onKeyDown,
    }),
    [onKeyDown, options.label]
  );

  const cancel = useCallback(() => finish('cancel'), [finish]);
  const allowedOperations = options.constraints?.operations?.join();
  const operations = useMemo(
    () =>
      allowedOperations === undefined
        ? ALL_OPERATIONS
        : ALL_OPERATIONS.filter(operation => allowedOperations.includes(operation)),
    [allowedOperations]
  );

  return useMemo(
    () => ({
      frame: options.frame,
      isActive: active,
      transaction,
      guides,
      operations,
      cancel,
      getDragProps,
      getHandleProps,
      getRotateProps,
      getKeyboardProps,
    }),
    [
      options.frame,
      active,
      transaction,
      guides,
      operations,
      cancel,
      getDragProps,
      getHandleProps,
      getRotateProps,
      getKeyboardProps,
    ]
  );
}
