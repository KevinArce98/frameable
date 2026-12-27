import { frameDelta, pinch, screenToSurface } from 'frameable-core';
import { framesEqual } from 'frameable-core/internal';
import type {
  Constraints,
  Frame,
  Guide,
  Matrix,
  Modifiers,
  Operation,
  Point,
  PointPair,
  Snapper,
  SnapResult,
  Transaction,
  TransactionPhase,
} from 'frameable-core';
import { onNextFrame } from './batch';
import { viewOf } from './dom';
import { clientPoint, readModifiers, startsOnIgnored, startsOutside, tryCapture } from './events';
import type { PointerInput } from './events';
import { evenIfItThrows } from './evenIfItThrows';
import { claimPointer, interruptPointers } from './pointerClaims';
import { crossAxisOf, sameGuides, snapWithin, thresholdIn } from './snapping';
import { surfaceFor } from './surface';
import type { Host } from './surface';
import { nextTransactionId } from './transactionId';

export type InterruptedController = {
  cancel: () => void;
  transaction?: Transaction | null | undefined;
};

export type PinchOptions = {
  frame: Frame;
  onChange: (frame: Frame) => void;
  onTransaction?: ((transaction: Transaction) => void) | undefined;
  constraints?: Constraints | undefined;
  snap?: Snapper | readonly Snapper[] | undefined;
  snapThreshold?: number | undefined;
  rotationThreshold?: number | undefined;
  canStart?: ((fingers: PointPair) => boolean) | undefined;
  disabled?: boolean | undefined;
  controllers: readonly InterruptedController[];
};

export type PinchState = { isActive: boolean; guides: Guide[] };

export const IDLE_PINCH: PinchState = { isActive: false, guides: [] };

export type PinchInteractions = {
  pointerDownCapture: (event: PointerInput) => void;
  pointerMoveCapture: (event: PointerInput) => void;
  pointerUpCapture: (event: PointerInput) => void;
  pointerCancelCapture: (event: PointerInput) => void;
  cancel: () => void;
};

type Contact = {
  pointerId: number;
  pointerType: string;
  client: Point;
  ignored: boolean;
  isResting: boolean;
};

type ContactPair = readonly [Contact, Contact];

type Session = {
  id: string;
  view: Window;
  contacts: ContactPair;
  initial: Frame;
  base: Frame;
  matrix: Matrix;
  start: PointPair;
  moved: boolean;
  isOpen: boolean;
  written: Frame;
  modifiers: Modifiers;
  raf: number;
  releaseClaims: () => void;
  unsubscribe: () => void;
};

function locate([first, second]: ContactPair, matrix: Matrix): PointPair {
  return [screenToSurface(first.client, matrix), screenToSurface(second.client, matrix)];
}

const SAME_FRAME_TOLERANCE = 1;
const NAMED_FRAME_TOLERANCE = 16;

function hasChanged(kind: Operation, { base }: Session, frame: Frame): boolean {
  if (kind === 'move') return true;
  return kind === 'rotate' ? frame.rotation !== base.rotation : frame.width !== base.width;
}

function snapPinched(s: Session, pinched: Frame, options: PinchOptions): SnapResult {
  const { constraints, snap, snapThreshold } = options;
  const { operations, axis } = constraints ?? {};
  let result: SnapResult = { frame: pinched, guides: [] };
  for (const kind of ['rotate', 'resize', 'move'] as const) {
    const isAllowed = !operations || operations.includes(kind);
    if (!isAllowed || !hasChanged(kind, s, pinched)) continue;
    const next = snapWithin(result.frame, {
      snap,
      constraints,
      lockedAxis: kind === 'move' ? crossAxisOf(axis) : undefined,
      ctx: {
        kind,
        threshold: thresholdIn(s.matrix, snapThreshold),
        source: 'pointer',
        modifiers: s.modifiers,
        initial: s.initial,
        ...(kind === 'resize' ? { aspectRatio: pinched.width / pinched.height } : {}),
      },
    });
    const keepsGuides = next.frame === result.frame;
    result = keepsGuides ? { ...next, guides: [...result.guides, ...next.guides] } : next;
  }
  return result;
}

export function createPinchController({
  options,
  surface,
  setState,
  batch,
}: Host<PinchOptions, PinchState>): PinchInteractions {
  const contacts = new Map<number, Contact>();
  let session: Session | null = null;
  let { guides } = IDLE_PINCH;

  const report = (state: PinchState) => {
    guides = state.guides;
    setState(state);
  };

  const emit = (s: Session, phase: TransactionPhase, frame: Frame) => {
    options().onTransaction?.({
      id: s.id,
      kind: 'pinch',
      phase,
      initial: s.initial,
      frame,
      delta: frameDelta(s.initial, frame),
      modifiers: s.modifiers,
      source: 'pointer',
    });
  };

  const compute = (s: Session): SnapResult => {
    if (!s.moved) return { frame: s.base, guides: [] };
    const current = options();
    const { constraints, rotationThreshold } = current;
    const fingers = locate(s.contacts, s.matrix);
    const pinched = pinch(s.base, s.start, fingers, { ...constraints, rotationThreshold });
    return snapPinched(s, pinched, current);
  };

  const begin = (s: Session) => {
    s.isOpen = true;
    report({ isActive: true, guides });
    emit(s, 'start', s.base);
  };

  const startFromLatestFrame = (s: Session) => {
    const { frame } = options();
    s.base = frame;
    s.initial = frame;
    s.written = frame;
  };

  const flush = () => {
    const s = session;
    if (!s) return;
    s.raf = 0;
    if (!s.isOpen) startFromLatestFrame(s);
    const { frame, guides: nextGuides } = compute(s);
    const hasMoved = !framesEqual(frame, s.written);
    if (!hasMoved && (!s.isOpen || sameGuides(nextGuides, guides))) return;
    if (!s.isOpen) begin(s);
    if (session !== s) return;
    report({ isActive: true, guides: nextGuides });
    if (!hasMoved) return;
    s.written = frame;
    options().onChange(frame);
    if (session === s) emit(s, 'update', frame);
  };

  const schedule = (s: Session) => {
    s.moved = true;
    if (!s.raf) s.raf = onNextFrame(s.view, flush, batch);
  };

  const finish = (phase: 'end' | 'cancel') => {
    const s = session;
    if (!s) return;
    if (s.raf) s.view.cancelAnimationFrame(s.raf);
    s.view.removeEventListener('keydown', onWindowKey, true);
    s.unsubscribe();
    s.releaseClaims();
    session = null;
    for (const contact of s.contacts) contact.ignored = true;
    if (!s.isOpen) startFromLatestFrame(s);
    const frame = phase === 'cancel' ? s.initial : compute(s).frame;
    if (!s.isOpen && framesEqual(frame, s.written)) return;
    if (!s.isOpen) begin(s);
    const settle = () => {
      if (!framesEqual(frame, s.written)) options().onChange(frame);
    };
    evenIfItThrows(settle, () => {
      report(IDLE_PINCH);
      emit(s, phase, frame);
    });
  };

  const cancel = () => finish('cancel');

  const onWindowKey = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    cancel();
  };

  const claimAll = (pair: ContactPair) => {
    const releases = pair.map(({ pointerId }) =>
      claimPointer(pointerId, { cancel, isGesture: true })
    );
    return () => releases.forEach(release => release());
  };

  const start = (pair: ContactPair, event: PointerInput) => {
    const { frame: base, controllers } = options();
    const isPinched = (tolerance: number) => (transaction: Transaction) =>
      framesEqual(transaction.frame, base, tolerance);
    const named = controllers.flatMap(({ transaction }) => transaction ?? []);
    const found = interruptPointers([...contacts.keys()]);
    const interrupted =
      named.find(isPinched(NAMED_FRAME_TOLERANCE)) ?? found.find(isPinched(SAME_FRAME_TOLERANCE));
    for (const controller of controllers) controller.cancel();
    if (interrupted) options().onChange(base);

    for (const contact of contacts.values()) contact.ignored = !pair.includes(contact);
    const host = event.currentTarget as Element;
    const view = viewOf(host);
    for (const { pointerId } of pair) tryCapture(host, pointerId);
    const currentSurface = surfaceFor(surface(), host);
    const matrix = currentSurface.getMatrix();
    view.addEventListener('keydown', onWindowKey, true);
    const s: Session = {
      id: nextTransactionId(),
      view,
      contacts: pair,
      initial: interrupted?.initial ?? base,
      base,
      matrix,
      start: locate(pair, matrix),
      moved: false,
      isOpen: false,
      written: base,
      modifiers: readModifiers(event),
      raf: 0,
      releaseClaims: claimAll(pair),
      unsubscribe: currentSurface.subscribe(() => {
        s.matrix = currentSurface.getMatrix();
        schedule(s);
      }),
    };
    session = s;
    if (interrupted) begin(s);
  };

  const forgetLostContacts = (pointerType: string) => {
    for (const contact of contacts.values()) {
      if (contact.pointerType !== pointerType) continue;
      contacts.delete(contact.pointerId);
      if (session?.contacts.includes(contact)) cancel();
    }
  };

  const follow = (contact: Contact, event: PointerInput) => {
    const { x, y } = contact.client;
    if (event.clientX === x && event.clientY === y) return;
    contact.client = clientPoint(event);
    if (!session) return;
    session.modifiers = readModifiers(event);
    schedule(session);
  };

  const refuse = (event: PointerInput) => {
    event.preventDefault();
    event.stopPropagation();
    interruptPointers([event.pointerId]);
  };

  const mayStart = (pair: ContactPair, { currentTarget }: PointerInput): boolean => {
    const { disabled, constraints, canStart } = options();
    if (disabled || constraints?.operations?.length === 0) return false;
    if (!canStart) return true;
    return canStart(locate(pair, surfaceFor(surface(), currentTarget as Element).getMatrix()));
  };

  const pointerDownCapture = (event: PointerInput) => {
    if (startsOutside(event) || startsOnIgnored(event)) return;
    const { pointerId, pointerType } = event;
    if (event.isPrimary) forgetLostContacts(pointerType);
    const ignored = session !== null;
    if (!ignored && pointerType === 'mouse') return;
    const first = [...contacts.values()].find(other => !other.ignored);
    const client = clientPoint(event);
    const contact = { pointerId, pointerType, client, ignored, isResting: false };
    contacts.set(pointerId, contact);
    if (ignored) return refuse(event);
    if (!first || event.defaultPrevented || !mayStart([first, contact], event)) return;
    event.preventDefault();
    event.stopPropagation();
    start([first, contact], event);
  };

  const pointerMoveCapture = (event: PointerInput) => {
    const contact = contacts.get(event.pointerId);
    if (!contact) return;
    if (contact.ignored || contact.isResting || session) event.stopPropagation();
    if (!contact.ignored) follow(contact, event);
  };

  const lift = (event: PointerInput, phase: 'end' | 'cancel') => {
    const contact = contacts.get(event.pointerId);
    if (!contact) return;
    contacts.delete(event.pointerId);
    if (contact.ignored || contact.isResting || session) event.stopPropagation();
    if (contact.ignored) return;
    follow(contact, event);
    const pair = session?.contacts ?? [];
    finish(phase);
    for (const resting of pair)
      if (resting !== contact) Object.assign(resting, { ignored: false, isResting: true });
  };

  return {
    pointerDownCapture,
    pointerMoveCapture,
    pointerUpCapture: event => lift(event, 'end'),
    pointerCancelCapture: event => lift(event, 'cancel'),
    cancel,
  };
}
