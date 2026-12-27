import { combineSelection, marqueeFrame, screenToSurface, selectInMarquee } from 'frameable-core';
import { framesEqual, toggleSelection } from 'frameable-core/internal';
import type {
  Frame,
  Modifiers,
  Point,
  SelectionMode,
  SelectionTransaction,
  TransactionPhase,
  TransactionSource,
  Viewport,
} from 'frameable-core';
import { DRAG_THRESHOLD } from './defaults';
import { elementsInside, focusQuietly, viewOf } from './dom';
import { createDrag } from './drag';
import type { DragState } from './drag';
import {
  ITEM_ATTRIBUTE,
  NO_MODIFIERS,
  LIVE_CONTROL,
  clientPoint,
  distance,
  isMainPress,
  readModifiers,
  shortcutKey,
  startsOnInteractive,
  startsOutside,
} from './events';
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

type PressDetails = { isOnFrame: boolean; modifiers: Modifiers };

type Session = {
  id: string;
  base: readonly string[];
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
  let lastPress: PressDetails | null = null;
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

  const changeOf = ({ id, base }: Session, { modifiers }: DragState): Change => ({
    id,
    initial: base,
    modifiers,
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

  const resolve = (
    { base }: Session,
    { start, point, modifiers: { shift, alt } }: DragState
  ): { ids: string[]; frame: Frame } => {
    const { items, getFrame, getId, mode } = options();
    const frame = marqueeFrame(start, point ?? start);
    const hits = selectInMarquee(items, frame, getFrame, mode).map(item => idOf(item, getId));
    return { ids: combineSelection(base, hits, { shift: adds(shift), alt }), frame };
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

  const begin = (state: DragState) => {
    const base = currentSelection();
    session = { id: nextTransactionId(), base, written: { ids: base, marquee: null } };
    emit(changeOf(session, state), 'start', base, null);
  };

  const update = (state: DragState) => {
    const s = session;
    if (!s) return;
    const { ids, frame } = resolve(s, state);
    const { ids: previousIds, marquee } = s.written;
    if (marquee && framesEqual(marquee, frame) && sameIds(ids, previousIds)) return;
    setMarquee(frame);
    write(s, ids, frame);
    if (session === s) emit(changeOf(s, state), 'update', ids, frame);
  };

  const click = ({ start }: DragState) => {
    if (!lastPress) return;
    const { isOnFrame, modifiers } = lastPress;
    if (adds(modifiers.shift) || modifiers.alt) return;
    changeAtOnce(isOnFrame ? topmostAt(start) : [], 'pointer', modifiers);
  };

  const finish = (phase: 'end' | 'cancel', state: DragState) => {
    const s = session;
    session = null;
    if (!s) {
      if (phase === 'end') click(state);
      return;
    }
    setMarquee(null);
    const { ids, frame } = phase === 'end' ? resolve(s, state) : { ids: [...s.base], frame: null };
    evenIfItThrows(
      () => write(s, ids, frame),
      () => emit(changeOf(s, state), phase, ids, frame)
    );
  };

  const drag = createDrag({
    batch,
    dragThreshold: () => options().dragThreshold,
    hasOwnHandlers: true,
    capturesAt: 'threshold',
    claim: { isPress: true },
    ignoresMove: event => event.defaultPrevented,
    begin,
    update,
    finish,
  });

  const pointerDown = (event: PointerInput) => {
    const { disabled, interactiveSelector } = options();
    if (disabled || !isMainPress(event) || startsOutside(event)) return;
    if (drag.isLive() && !event.isPrimary) return;
    if (closestInside(event, `${ITEM}, ${LIVE_CONTROL}`)) return;
    if (startsOnInteractive(event, interactiveSelector)) return;
    event.preventDefault();
    drag.end();
    const target = event.currentTarget as Element;
    focusQuietly(target);
    lastPress = {
      isOnFrame: closestInside(event, CONTROL) !== null,
      modifiers: readModifiers(event),
    };
    drag.start(event, { surface: surfaceAround(target) });
  };

  const dragThreshold = () => options().dragThreshold ?? DRAG_THRESHOLD;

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
    if (disabled || drag.isLive() || startsOutside(event)) return;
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
    pointerMove: drag.pointerMove,
    pointerUp: drag.pointerUp,
    pointerCancel: drag.pointerCancel,
    itemPointerDownCapture,
    keyDown: unlessPrevented(keyDown),
    remeasure: drag.remeasure,
    selectAll,
    clear,
    cancel: () => {
      pendingPress?.abort();
      drag.cancel();
    },
  };
}
