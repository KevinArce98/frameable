import { combineSelection, marqueeFrame, screenToSurface, selectInMarquee } from 'frameable-core';
import { framesEqual, toggleSelection } from 'frameable-core/internal';
import type {
  Frame,
  Matrix,
  Modifiers,
  Point,
  SelectionMode,
  SelectionTransaction,
  TransactionPhase,
  TransactionSource,
  Viewport,
} from 'frameable-core';
import { onNextFrame } from './batch';
import { swallowClickAfter } from './clicks';
import { DRAG_THRESHOLD } from './defaults';
import { elementsInside, focusQuietly, viewOf } from './dom';
import { startEdgePan } from './edgePan';
import {
  ITEM_ATTRIBUTE,
  NO_MODIFIERS,
  LIVE_CONTROL,
  clientPoint,
  distance,
  isHovering,
  isMainPress,
  readModifiers,
  shortcutKey,
  startsOnInteractive,
  startsOutside,
  tryCapture,
  tryRelease,
} from './events';
import { followStrayPointer } from './strayPointer';
import type { KeyInput, PointerInput } from './events';
import { evenIfItThrows } from './evenIfItThrows';
import { idOf } from './identity';
import { createPendingWrite } from './pendingWrite';
import { claimPointer } from './pointerClaims';
import { createSurface, screenSurface, surfaceFor } from './surface';
import type { Host, SurfaceHandle } from './surface';
import { nextTransactionId } from './transactionId';

export type SelectionOptions<T> = {
  items: readonly T[];
  selected: readonly string[];
  onChange: (selected: string[]) => void;
  onTransaction?: ((transaction: SelectionTransaction) => void) | undefined;
  getFrame: (item: T) => Frame;
  getId?: ((item: T) => string) | undefined;
  mode?: SelectionMode | undefined;
  additive?: boolean | undefined;
  disabled?: boolean | undefined;
  dragThreshold?: number | undefined;
  interactiveSelector?: string | false | undefined;
  viewport?: Viewport | undefined;
};

type PointerListener = (event: PointerInput) => void;

export type SelectionInteractions = {
  pointerDownCapture: PointerListener;
  pointerDown: PointerListener;
  pointerMove: PointerListener;
  pointerUp: PointerListener;
  pointerCancel: PointerListener;
  itemPointerDownCapture: (id: string, event: PointerInput) => void;
  keyDown: (event: KeyInput) => void;
  remeasure: () => void;
  selectAll: () => void;
  clear: () => void;
  cancel: () => void;
};

type Session = {
  id: string;
  pointerId: number;
  target: Element;
  surface: SurfaceHandle;
  matrix: Matrix;
  startScreen: Point;
  start: Point;
  client: Point;
  base: readonly string[];
  active: boolean;
  isOnFrame: boolean;
  down: Modifiers;
  latest: { point: Point; modifiers: Modifiers };
  stopEdgePan: () => void;
  stopFollowing: () => void;
  releaseClaim: () => void;
  unsubscribe: () => void;
  raf: number;
  written: { ids: readonly string[]; marquee: Frame | null };
};

type Change = Pick<SelectionTransaction, 'id' | 'initial' | 'modifiers' | 'source'>;

const ITEM = `[${ITEM_ATTRIBUTE}]`;
const CONTROL = '[data-frameable]';

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

function closestInside(event: PointerInput, selector: string): Element | null {
  return elementsInside(event).find(element => element.matches(selector)) ?? null;
}

function unlessPrevented<E extends { readonly defaultPrevented: boolean }>(
  listener: (event: E) => void
): (event: E) => void {
  return event => {
    if (!event.defaultPrevented) listener(event);
  };
}

export function createSelectionController<T>({
  options,
  surface,
  setState: setMarquee,
  batch,
}: Host<SelectionOptions<T>, Frame | null>): SelectionInteractions {
  let session: Session | null = null;
  let pendingPress: AbortController | null = null;
  const pendingWrite = createPendingWrite<readonly string[], readonly string[]>();

  const currentSelection = () => {
    const { selected } = options();
    return pendingWrite.read(selected) ?? selected;
  };

  const change = (ids: string[]) => {
    const { selected, onChange } = options();
    pendingWrite.remember(selected, ids);
    onChange(ids);
  };

  const emit = (
    details: Change,
    phase: TransactionPhase,
    selected: readonly string[],
    marquee: Frame | null
  ) => options().onTransaction?.({ ...details, kind: 'select', phase, selected, marquee });

  const changeOf = ({ id, base, latest }: Session): Change => ({
    id,
    initial: base,
    modifiers: latest.modifiers,
    source: 'pointer',
  });

  const changeAtOnce = (
    ids: string[],
    source: TransactionSource,
    modifiers: Modifiers = NO_MODIFIERS
  ) => {
    const initial = currentSelection();
    if (sameIds(ids, initial)) return;
    const transaction = { id: nextTransactionId(), initial, modifiers, source };
    emit(transaction, 'start', initial, null);
    change(ids);
    emit(transaction, 'update', ids, null);
    emit(transaction, 'end', ids, null);
  };

  const adds = (shift: boolean): boolean => shift || Boolean(options().additive);

  const resolve = (s: Session): { ids: string[]; frame: Frame } => {
    const { items, getFrame, getId, mode } = options();
    const frame = marqueeFrame(s.start, s.latest.point);
    const hits = selectInMarquee(items, frame, getFrame, mode).map(item => idOf(item, getId));
    const { shift, alt } = s.latest.modifiers;
    return { ids: combineSelection(s.base, hits, { shift: adds(shift), alt }), frame };
  };

  const surfaceAround = (element: Element): SurfaceHandle => {
    const provided = options().viewport ? surface() : surfaceFor(surface(), element);
    if (provided !== screenSurface) return provided;
    return createSurface({
      element: () => element as HTMLElement,
      viewport: () => options().viewport,
    });
  };

  const topmostAt = (point: Point): string[] => {
    const { items, getFrame, getId } = options();
    const topmost = selectInMarquee(items, marqueeFrame(point, point), getFrame).at(-1);
    return topmost === undefined ? [] : [idOf(topmost, getId)];
  };

  const write = (s: Session, ids: string[], marquee: Frame | null) => {
    const { ids: previous } = s.written;
    s.written = { ids, marquee };
    if (!sameIds(ids, previous)) change(ids);
  };

  const flush = () => {
    const s = session;
    if (!s) return;
    if (s.raf) viewOf(s.target).cancelAnimationFrame(s.raf);
    s.raf = 0;
    const { ids, frame } = resolve(s);
    const { ids: previousIds, marquee } = s.written;
    if (marquee && framesEqual(marquee, frame) && sameIds(ids, previousIds)) return;
    setMarquee(frame);
    write(s, ids, frame);
    if (session === s) emit(changeOf(s), 'update', ids, frame);
  };

  const schedule = (s: Session) => {
    if (s.active && !s.raf) s.raf = onNextFrame(viewOf(s.target), flush, batch);
  };

  const moveUnderPointer = (s: Session, matrix: Matrix) => {
    s.matrix = matrix;
    s.latest = { ...s.latest, point: screenToSurface(s.client, matrix) };
  };

  const remeasure = () => {
    const s = session;
    if (!s) return;
    moveUnderPointer(s, s.surface.getMatrix());
    schedule(s);
  };

  const finish = (phase: 'end' | 'cancel') => {
    const s = session;
    if (!s) return;
    const view = viewOf(s.target);
    if (s.raf) view.cancelAnimationFrame(s.raf);
    view.removeEventListener('keydown', onWindowKey, true);
    view.removeEventListener('keyup', onWindowKey, true);
    s.stopEdgePan();
    s.stopFollowing();
    s.releaseClaim();
    s.unsubscribe();
    session = null;
    tryRelease(s.target, s.pointerId);
    if (!s.active) {
      if (phase === 'end' && !adds(s.down.shift) && !s.down.alt)
        changeAtOnce(s.isOnFrame ? topmostAt(s.start) : [], 'pointer', s.down);
      return;
    }
    setMarquee(null);
    const { ids, frame } = phase === 'end' ? resolve(s) : { ids: [...s.base], frame: null };
    evenIfItThrows(
      () => write(s, ids, frame),
      () => emit(changeOf(s), phase, ids, frame)
    );
  };

  const onWindowKey = (event: KeyboardEvent) => {
    const s = session;
    if (!s) return;
    if (event.type === 'keydown' && event.key === 'Escape') {
      event.preventDefault();
      return finish('cancel');
    }
    const next = readModifiers(event);
    const { point, modifiers: previous } = s.latest;
    if (next.shift === previous.shift && next.alt === previous.alt) return;
    s.latest = { point, modifiers: next };
    schedule(s);
  };

  const pointerDown = (event: PointerInput) => {
    const { disabled, selected, interactiveSelector } = options();
    if (disabled || !isMainPress(event) || startsOutside(event)) return;
    if (session && !event.isPrimary) return;
    if (closestInside(event, `${ITEM}, ${LIVE_CONTROL}`)) return;
    if (startsOnInteractive(event, interactiveSelector)) return;
    event.preventDefault();
    finish('cancel');
    const target = event.currentTarget as Element;
    const view = viewOf(target);
    focusQuietly(target);
    const currentSurface = surfaceAround(target);
    const matrix = currentSurface.getMatrix();
    const startScreen = clientPoint(event);
    const start = screenToSurface(startScreen, matrix);
    const modifiers = readModifiers(event);
    view.addEventListener('keydown', onWindowKey, true);
    view.addEventListener('keyup', onWindowKey, true);
    const s: Session = {
      id: nextTransactionId(),
      pointerId: event.pointerId,
      target,
      surface: currentSurface,
      matrix,
      startScreen,
      start,
      client: startScreen,
      base: selected,
      active: false,
      isOnFrame: closestInside(event, CONTROL) !== null,
      down: modifiers,
      latest: { point: start, modifiers },
      stopEdgePan: () => undefined,
      stopFollowing: followStrayPointer(target, event.pointerId, {
        move: unlessPrevented(pointerMove),
        up: pointerUp,
        cancel: pointerCancel,
      }),
      releaseClaim: claimPointer(event.pointerId, {
        cancel: () => finish('cancel'),
        isPress: true,
      }),
      unsubscribe: currentSurface.subscribe(remeasure),
      raf: 0,
      written: { ids: selected, marquee: null },
    };
    session = s;
  };

  const dragThreshold = () => options().dragThreshold ?? DRAG_THRESHOLD;

  const track = (event: PointerInput): Session | null => {
    const s = session;
    if (!s || event.pointerId !== s.pointerId) return null;
    s.client = clientPoint(event);
    s.latest = { point: screenToSurface(s.client, s.matrix), modifiers: readModifiers(event) };
    const traveled = distance(s.startScreen, s.client);
    if (!s.active && traveled > 0 && traveled >= dragThreshold()) {
      s.active = true;
      s.base = currentSelection();
      s.written = { ids: s.base, marquee: null };
      swallowClickAfter(event, s.target);
      tryCapture(s.target, s.pointerId);
      s.stopEdgePan = startEdgePan(s.surface, {
        start: s.startScreen,
        client: () => s.client,
        batch,
        follow: matrix => {
          moveUnderPointer(s, matrix);
          flush();
        },
      });
      emit(changeOf(s), 'start', s.base, null);
    }
    return session === s ? s : null;
  };

  const pointerMove = (event: PointerInput) => {
    if (event.pointerId === session?.pointerId && isHovering(event)) return finish('end');
    const s = track(event);
    if (s) schedule(s);
  };

  const pointerUp = (event: PointerInput) => {
    if (track(event)) finish('end');
  };

  const pointerCancel = (event: PointerInput) => {
    if (event.pointerId === session?.pointerId) finish('cancel');
  };

  const claimPress = (pointerId: number, onPan?: () => void) => {
    const press = new AbortController();
    const cancel = () => press.abort();
    const claim = { cancel, isPress: true, ...(onPan ? { onPan } : {}) };
    press.signal.addEventListener('abort', claimPointer(pointerId, claim));
    pendingPress = press;
    return press;
  };

  const selectUnlessPanned = (ids: string[], event: PointerInput) => {
    const { pointerId } = event;
    const view = viewOf(event.currentTarget as Element);
    const previous = [...currentSelection()];
    changeAtOnce(ids, 'pointer', readModifiers(event));
    const restore = () => {
      press.abort();
      if (sameIds(currentSelection(), ids)) changeAtOnce(previous, 'pointer');
    };
    const press = claimPress(pointerId, restore);
    const { signal } = press;
    const endWith = (type: 'pointerup' | 'pointercancel', end: () => void) =>
      view.addEventListener(type, next => next.pointerId === pointerId && end(), {
        capture: true,
        signal,
      });
    endWith('pointerup', () => press.abort());
    endWith('pointercancel', restore);
  };

  const changeOnClick = (event: PointerInput, nextSelection: () => string[]) => {
    const { pointerId } = event;
    const view = viewOf(event.currentTarget as Element);
    const pressed = clientPoint(event);
    const press = claimPress(pointerId);
    const { signal } = press;
    const select = () => {
      if (signal.aborted) return;
      press.abort();
      changeAtOnce(nextSelection(), 'pointer', readModifiers(event));
    };
    const onPointer = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      const moved = distance(pressed, clientPoint(next));
      const dragged = moved > 0 && moved >= dragThreshold();
      if (dragged || next.type === 'pointercancel') return press.abort();
      if (next.type !== 'pointerup') return;
      view.addEventListener('pointerup', select, { signal });
      setTimeout(select);
    };
    const onKey = ({ key }: KeyboardEvent) => {
      if (key === 'Escape') press.abort();
    };
    view.addEventListener('pointermove', onPointer, { capture: true, signal });
    view.addEventListener('pointerup', onPointer, { capture: true, signal });
    view.addEventListener('pointercancel', onPointer, { capture: true, signal });
    view.addEventListener('keydown', onKey, { capture: true, signal });
  };

  const pointerDownCapture = (event: PointerInput) => {
    const { disabled, selected, interactiveSelector } = options();
    if (disabled || !isMainPress(event) || startsOutside(event)) return;
    pendingPress?.abort();
    if (adds(event.shiftKey) || selected.length < 2 || closestInside(event, ITEM)) return;
    if (!closestInside(event, LIVE_CONTROL)?.matches('[data-frameable="move"]')) return;
    if (startsOnInteractive(event, interactiveSelector)) return;
    const matrix = surfaceAround(event.currentTarget as Element).getMatrix();
    const point = screenToSurface(clientPoint(event), matrix);
    const topmost = topmostAt(point);
    if (topmost.length > 0) changeOnClick(event, () => topmost);
  };

  const itemPointerDownCapture = (id: string, event: PointerInput) => {
    const { disabled, selected } = options();
    if (event.defaultPrevented || disabled || !isMainPress(event) || startsOutside(event)) return;
    pendingPress?.abort();
    if (!selected.includes(id))
      selectUnlessPanned(adds(event.shiftKey) ? [...selected, id] : [id], event);
    else if (adds(event.shiftKey))
      changeOnClick(event, () => currentSelection().filter(other => other !== id));
    else if (selected.length > 1) changeOnClick(event, () => [id]);
  };

  const everyId = () => {
    const { items, getId } = options();
    return items.map(item => idOf(item, getId));
  };

  const selectAll = () => changeAtOnce(everyId(), 'programmatic');

  const clear = () => changeAtOnce([], 'programmatic');

  const focusWhenLost = (element: Element) =>
    viewOf(element).requestAnimationFrame(() => {
      const { activeElement, body } = element.ownerDocument;
      if (activeElement === body && element.isConnected) focusQuietly(element);
    });

  const clearUnlessCancelling = (element: Element) => {
    const onWindowEscape = ({ key, defaultPrevented }: KeyboardEvent) => {
      if (key !== 'Escape' || defaultPrevented) return;
      changeAtOnce([], 'keyboard');
      focusWhenLost(element);
    };
    const listeners = new AbortController();
    const { signal } = listeners;
    viewOf(element).addEventListener('keydown', onWindowEscape, { once: true, signal });
    setTimeout(() => listeners.abort());
  };

  const selectOnKeyUp = (id: string, modifiers: Modifiers, view: Window) => {
    pendingPress?.abort();
    const press = new AbortController();
    const { signal } = press;
    pendingPress = press;
    const onKeyUp = ({ key, defaultPrevented }: KeyboardEvent) => {
      if (key !== ' ') return;
      press.abort();
      if (!defaultPrevented)
        changeAtOnce(
          adds(modifiers.shift) ? toggleSelection(currentSelection(), id) : [id],
          'keyboard',
          modifiers
        );
    };
    view.addEventListener('keyup', onKeyUp, { signal });
    view.addEventListener('blur', () => press.abort(), { signal });
  };

  const keyDown = (event: KeyInput) => {
    const { disabled, interactiveSelector } = options();
    if (disabled || session || startsOutside(event)) return;
    if (startsOnInteractive(event, interactiveSelector)) return;
    const { key } = event;
    if (key === 'Escape') return clearUnlessCancelling(event.currentTarget as Element);
    if (shortcutKey(event).toLowerCase() === 'a' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      return changeAtOnce(everyId(), 'keyboard', readModifiers(event));
    }
    const focused = event.target as Element;
    const id = focused.getAttribute(ITEM_ATTRIBUTE);
    if (key !== ' ' || id === null) return;
    event.preventDefault();
    if (!event.repeat) selectOnKeyUp(id, readModifiers(event), viewOf(focused));
  };

  return {
    pointerDownCapture: unlessPrevented(pointerDownCapture),
    pointerDown: unlessPrevented(pointerDown),
    pointerMove: unlessPrevented(pointerMove),
    pointerUp,
    pointerCancel,
    itemPointerDownCapture,
    keyDown: unlessPrevented(keyDown),
    remeasure,
    selectAll,
    clear,
    cancel: () => {
      pendingPress?.abort();
      finish('cancel');
    },
  };
}
