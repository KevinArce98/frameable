import { center, moveItem, nextSortPosition, sortPositionAt, sortTargets } from 'frameable-core';
import { framesEqual } from 'frameable-core/internal';
import type {
  Frame,
  Modifiers,
  Point,
  SortPosition,
  SortTarget,
  SortTransaction,
  SortableList,
  TransactionPhase,
} from 'frameable-core';
import { ARROWS } from './defaults';
import { focusQuietly, viewOf } from './dom';
import { createDrag, travelOf } from './drag';
import { isOnPannedCanvas } from './edgePan';
import { evenIfItThrows } from './evenIfItThrows';
import {
  hasCommandKey,
  isMainPress,
  readModifiers,
  startsOnInteractive,
  startsOutside,
} from './events';
import type { FocusInput, KeyInput, PointerInput } from './events';
import { createHold, delayFor } from './hold';
import type { Press } from './hold';
import { idOf } from './identity';
import { surfaceHolding } from './surface';
import type { Host } from './surface';
import { nextTransactionId } from './transactionId';

export type SortableOptions<T> = {
  lists: readonly SortableList<T>[];
  getFrame: (item: T) => Frame;
  getId?: ((item: T) => string) | undefined;
  getLabel?: ((item: T) => string) | undefined;
  onChange: (lists: SortableList<T>[]) => void;
  onTransaction?: ((transaction: SortTransaction<T>) => void) | undefined;
  canDrop?: ((move: { item: T; from: SortPosition; to: SortPosition }) => boolean) | undefined;
  dragThreshold?: number | undefined;
  pressDelay?: number | undefined;
  disabled?: boolean | undefined;
  interactiveSelector?: string | false | undefined;
};

export type SortableInteractions<T> = {
  pointerDown: (item: T, event: PointerInput) => void;
  keyDown: (item: T, event: KeyInput) => void;
  blur: (event: FocusInput) => void;
  cancel: () => void;
};

type Session<T> = Pick<
  SortTransaction<T>,
  'id' | 'itemId' | 'label' | 'from' | 'to' | 'initial' | 'source'
> & {
  item: T;
  start: Frame;
  targets: SortTarget[];
  root: Document | ShadowRoot;
  view: Window;
  namesakes: readonly Element[];
  modifiers: Modifiers;
  written: Frame | null;
};

const ITEM = 'data-frameable-sortable';

function elementsOf(root: Document | ShadowRoot, itemId: string): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(`[${ITEM}]`)].filter(
    element => element.getAttribute(ITEM) === itemId
  );
}

export function sortableElementId(itemId: string): string {
  return `frameable-sortable-${encodeURIComponent(itemId)}`;
}

export type SortListAttributes = { role: 'list'; 'aria-label'?: string; 'aria-owns'?: string };

export function listAttributes<T>(
  { items, label }: SortableList<T>,
  getId: ((item: T) => string) | undefined
): SortListAttributes {
  const owned = items.map(item => sortableElementId(idOf(item, getId))).join(' ');
  return {
    role: 'list',
    ...(label === undefined ? {} : { 'aria-label': label }),
    ...(owned ? { 'aria-owns': owned } : {}),
  };
}

export function labelOf<T>(
  item: T,
  { getId, getLabel }: Pick<SortableOptions<T>, 'getId' | 'getLabel'>
): string {
  return getLabel?.(item) ?? idOf(item, getId);
}

export function describeSort<T>(transaction: SortTransaction<T>): string | null {
  const { phase, source, label, from, to, lists } = transaction;
  if (phase === 'cancel') return `${label} is back where it was`;
  const list = lists.find(({ id }) => id === to.list);
  const name = lists.length > 1 && list ? ` in ${list.label ?? list.id}` : '';
  const place = `position ${to.index + 1} of ${list?.items.length ?? 0}${name}`;
  const isInPlace = samePosition(from, to);
  if (phase === 'end')
    return isInPlace && source === 'pointer' ? null : `${label} dropped, ${place}`;
  if (source === 'pointer') return null;
  return phase === 'start'
    ? `${label} picked up, ${place}. Use the arrow keys, Enter to drop, Escape to cancel.`
    : place;
}

function samePosition(a: SortPosition, b: SortPosition): boolean {
  return a.list === b.list && a.index === b.index;
}

export function createSortableController<T>({
  options,
  surface,
  setState: setTransaction,
  batch,
}: Host<SortableOptions<T>, SortTransaction<T> | null>): SortableInteractions<T> {
  let session: Session<T> | null = null;
  let isReordering = false;
  const hold = createHold();

  const positionOf = (itemId: string): SortPosition | null => {
    const { lists, getId } = options();
    for (const { id: list, items } of lists) {
      const index = items.findIndex(item => idOf(item, getId) === itemId);
      if (index !== -1) return { list, index };
    }
    return null;
  };

  const open = (
    item: T,
    source: Session<T>['source'],
    event: Press | KeyInput
  ): Session<T> | null => {
    const { lists, getFrame, getId } = options();
    const itemId = idOf(item, getId);
    const from = positionOf(itemId);
    if (!from) return null;
    const element = event.currentTarget as Element;
    const root = element.getRootNode() as Document | ShadowRoot;
    return {
      id: nextTransactionId(),
      item,
      itemId,
      label: labelOf(item, options()),
      from,
      to: from,
      initial: lists,
      source,
      start: { ...getFrame(item) },
      targets: sortTargets(lists, getFrame),
      root,
      view: viewOf(element),
      namesakes: elementsOf(root, itemId).filter(namesake => namesake !== element),
      modifiers: readModifiers(event),
      written: null,
    };
  };

  const emit = (
    { id, itemId, label, from, to, initial, source, modifiers }: Session<T>,
    phase: TransactionPhase,
    lists: readonly SortableList<T>[],
    frame: Frame | null
  ) => {
    const transaction: SortTransaction<T> = {
      id,
      kind: 'sort',
      phase,
      itemId,
      label,
      from,
      to,
      initial,
      lists,
      frame,
      modifiers,
      source,
    };
    setTransaction(phase === 'end' || phase === 'cancel' ? null : transaction);
    options().onTransaction?.(transaction);
  };

  const place = (s: Session<T>, to: SortPosition): readonly SortableList<T>[] => {
    const { lists, onChange } = options();
    const current = positionOf(s.itemId);
    const isSettled = current !== null && samePosition(current, to) && samePosition(s.to, to);
    s.to = to;
    if (!current || isSettled) return lists;
    const next = moveItem(lists, current, to);
    onChange(next);
    return next;
  };

  const accepts = ({ item, from }: Session<T>, to: SortPosition): boolean =>
    samePosition(to, from) || options().canDrop?.({ item, from, to }) !== false;

  const droppedAt = (s: Session<T>, frame: Frame): SortPosition => {
    const to = sortPositionAt(center(frame), s.targets, s.from);
    return accepts(s, to) ? to : s.to;
  };

  const steppedTo = (s: Session<T>, arrow: Point): SortPosition => {
    const places = s.targets.reduce((count, { slots }) => count + slots.length + 1, 0);
    let next = s.to;
    for (let step = 0; step < places; step += 1) {
      next = nextSortPosition(arrow, s.targets, next, s.from);
      if (accepts(s, next)) return next;
    }
    return s.to;
  };

  const elementOf = ({ root, itemId, namesakes }: Session<T>) =>
    elementsOf(root, itemId).find(candidate => !namesakes.includes(candidate));

  const focusedIn = ({ root, view }: Session<T>): Element | null => {
    const { activeElement } = root;
    return activeElement === view.document.body ? null : activeElement;
  };

  const hasLostItem = (s: Session<T>): boolean => {
    const focused = focusedIn(s);
    return focused ? focused.getAttribute(ITEM) !== s.itemId : !elementOf(s);
  };

  const keepFocus = (s: Session<T>) => {
    isReordering = true;
    s.view.requestAnimationFrame(() => {
      isReordering = false;
      const element = elementOf(s);
      if (!focusedIn(s)) element?.focus({ preventScroll: true });
      if (s.source === 'keyboard' && element && !isOnPannedCanvas(element))
        element.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      if (session === s && hasLostItem(s)) closeKeyboard('end');
    });
  };

  const draggedFrame = ({ start }: Session<T>, delta: Point | null): Frame | null =>
    delta && { ...start, x: start.x + delta.x, y: start.y + delta.y };

  const drag = createDrag({
    batch,
    dragThreshold: () => options().dragThreshold,
    begin: ({ modifiers }) => {
      const s = session;
      if (!s) return;
      const { lists, getFrame } = options();
      s.modifiers = modifiers;
      s.initial = lists;
      s.targets = sortTargets(lists, getFrame);
      s.from = s.to = positionOf(s.itemId) ?? s.from;
      emit(s, 'start', s.initial, null);
    },
    update: state => {
      const s = session;
      const frame = s && draggedFrame(s, travelOf(state));
      if (!s || !frame) return;
      if (s.written && framesEqual(frame, s.written)) return;
      s.written = frame;
      s.modifiers = state.modifiers;
      const lists = place(s, droppedAt(s, frame));
      if (session === s) emit(s, 'update', lists, frame);
    },
    finish: (phase, state) => {
      const s = session;
      const frame = s && draggedFrame(s, travelOf(state));
      session = null;
      if (!s || !frame) return;
      s.modifiers = state.modifiers;
      let { lists } = options();
      const settle = () => {
        lists = place(s, phase === 'end' ? droppedAt(s, frame) : s.from);
      };
      evenIfItThrows(settle, () => {
        keepFocus(s);
        emit(s, phase, lists, frame);
      });
    },
  });

  const closeKeyboard = (phase: 'end' | 'cancel') => {
    const s = session;
    if (s?.source !== 'keyboard') return;
    session = null;
    s.view.removeEventListener('keydown', onSessionKey, true);
    const lists = place(s, phase === 'end' ? s.to : s.from);
    emit(s, phase, lists, null);
  };

  const onSessionKey = (event: KeyboardEvent) => {
    const s = session;
    const arrow = ARROWS[event.key];
    if (!s || !(arrow || event.key === 'Enter' || event.key === 'Escape')) return;
    if (hasCommandKey(event) && event.key !== 'Escape') return;
    if (!isReordering && hasLostItem(s)) return closeKeyboard('end');
    event.preventDefault();
    event.stopPropagation();
    s.modifiers = readModifiers(event);
    if (arrow) {
      keepFocus(s);
      const lists = place(s, steppedTo(s, arrow));
      if (session === s) emit(s, 'update', lists, null);
    } else if (event.key === 'Escape' || !event.repeat) {
      keepFocus(s);
      closeKeyboard(event.key === 'Escape' ? 'cancel' : 'end');
    }
  };

  const lift = (item: T, event: Press, isHeld: boolean) => {
    hold.cancel();
    drag.end();
    closeKeyboard('end');
    const s = open(item, 'pointer', event);
    if (!s) return;
    focusQuietly(event.currentTarget);
    session = s;
    const currentSurface = surfaceHolding(surface(), event.currentTarget as Element);
    drag.start(event, { surface: currentSurface, isHeld });
  };

  const pointerDown = (item: T, event: PointerInput) => {
    const { disabled, interactiveSelector, pressDelay } = options();
    if (disabled || !isMainPress(event) || startsOutside(event)) return;
    if ((drag.isLive() || hold.isWaiting()) && !event.isPrimary) return;
    if (startsOnInteractive(event, interactiveSelector)) return;
    event.stopPropagation();
    const delay = delayFor(event, pressDelay);
    if (delay > 0) return hold.wait(event, delay, held => lift(item, held, true));
    event.preventDefault();
    lift(item, event, false);
  };

  const keyDown = (item: T, event: KeyInput) => {
    if (event.key !== 'Enter' || event.repeat || event.target !== event.currentTarget) return;
    if (event.defaultPrevented || options().disabled) return;
    if (session || hasCommandKey(event)) return;
    const s = open(item, 'keyboard', event);
    if (!s) return;
    event.preventDefault();
    session = s;
    s.view.addEventListener('keydown', onSessionKey, true);
    emit(s, 'start', s.initial, null);
  };

  const blur = (event: FocusInput) => {
    if (event.target === event.currentTarget && !isReordering) closeKeyboard('end');
  };

  return {
    pointerDown,
    keyDown,
    blur,
    cancel: () => {
      hold.cancel();
      drag.cancel();
      closeKeyboard('cancel');
    },
  };
}
