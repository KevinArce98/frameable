import { frameDelta, pinch, screenToSurface } from 'frameable-core';
import { framesEqual } from 'frameable-core/internal';
import type {
  Constraints,
  Frame,
  Matrix,
  Modifiers,
  Point,
  PointPair,
  Transaction,
  TransactionPhase,
} from 'frameable-core';
import { clientPoint, readModifiers, startsOutside, tryCapture } from './events';
import type { PointerInput } from './events';
import { claimPointer, interruptPointers } from './pointerClaims';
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
  disabled?: boolean | undefined;
  controllers: readonly InterruptedController[];
};

export type PinchInteractions = {
  pointerDownCapture: (event: PointerInput) => void;
  pointerMoveCapture: (event: PointerInput) => void;
  pointerUpCapture: (event: PointerInput) => void;
  pointerCancelCapture: (event: PointerInput) => void;
  cancel: () => void;
};

type Contact = { pointerId: number; pointerType: string; client: Point; ignored: boolean };

type ContactPair = readonly [Contact, Contact];

type Session = {
  id: string;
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

export function createPinchController({
  options,
  surface,
  setState: setIsActive,
}: Host<PinchOptions, boolean>): PinchInteractions {
  const contacts = new Map<number, Contact>();
  let session: Session | null = null;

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

  const compute = (s: Session): Frame =>
    s.moved ? pinch(s.base, s.start, locate(s.contacts, s.matrix), options().constraints) : s.base;

  const begin = (s: Session) => {
    s.isOpen = true;
    setIsActive(true);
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
    const frame = compute(s);
    if (framesEqual(frame, s.written)) return;
    if (!s.isOpen) begin(s);
    if (session !== s) return;
    s.written = frame;
    options().onChange(frame);
    if (session === s) emit(s, 'update', frame);
  };

  const schedule = (s: Session) => {
    s.moved = true;
    if (!s.raf) s.raf = requestAnimationFrame(flush);
  };

  const finish = (phase: 'end' | 'cancel') => {
    const s = session;
    if (!s) return;
    if (s.raf) cancelAnimationFrame(s.raf);
    window.removeEventListener('keydown', onWindowKey);
    s.unsubscribe();
    s.releaseClaims();
    session = null;
    for (const contact of s.contacts) contact.ignored = true;
    if (!s.isOpen) startFromLatestFrame(s);
    const frame = phase === 'cancel' ? s.initial : compute(s);
    if (!s.isOpen && framesEqual(frame, s.written)) return;
    if (!s.isOpen) begin(s);
    if (!framesEqual(frame, s.written)) options().onChange(frame);
    setIsActive(false);
    emit(s, phase, frame);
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
    const known = controllers.find(({ transaction }) => transaction)?.transaction;
    const found = interruptPointers(pair.map(({ pointerId }) => pointerId)).find(transaction =>
      framesEqual(transaction.frame, base, SAME_FRAME_TOLERANCE)
    );
    const interrupted = known ?? found;
    for (const controller of controllers) controller.cancel();
    if (interrupted) options().onChange(base);

    for (const contact of contacts.values()) contact.ignored = !pair.includes(contact);
    for (const { pointerId } of pair) tryCapture(event.currentTarget as Element, pointerId);
    const currentSurface = surface();
    const matrix = currentSurface.getMatrix();
    window.addEventListener('keydown', onWindowKey);
    const s: Session = {
      id: nextTransactionId(),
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

  const pointerDownCapture = (event: PointerInput) => {
    if (startsOutside(event)) return;
    const { pointerId, pointerType } = event;
    if (event.isPrimary) forgetLostContacts(pointerType);
    const ignored = session !== null;
    if (!ignored && pointerType === 'mouse') return;
    const first = [...contacts.values()].find(other => !other.ignored);
    const contact = { pointerId, pointerType, client: clientPoint(event), ignored };
    contacts.set(pointerId, contact);
    if (ignored) {
      event.stopPropagation();
      return;
    }
    const { disabled, constraints } = options();
    if (!first || disabled || constraints?.operations?.length === 0) return;
    event.preventDefault();
    event.stopPropagation();
    start([first, contact], event);
  };

  const pointerMoveCapture = (event: PointerInput) => {
    const contact = contacts.get(event.pointerId);
    if (!contact) return;
    if (contact.ignored || session) event.stopPropagation();
    if (!contact.ignored) follow(contact, event);
  };

  const lift = (event: PointerInput, phase: 'end' | 'cancel') => {
    const contact = contacts.get(event.pointerId);
    if (!contact) return;
    contacts.delete(event.pointerId);
    if (contact.ignored || session) event.stopPropagation();
    if (contact.ignored) return;
    follow(contact, event);
    finish(phase);
  };

  return {
    pointerDownCapture,
    pointerMoveCapture,
    pointerUpCapture: event => lift(event, 'end'),
    pointerCancelCapture: event => lift(event, 'cancel'),
    cancel,
  };
}
