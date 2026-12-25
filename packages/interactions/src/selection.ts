import {
  combineSelection,
  marqueeFrame,
  screenToSurface,
  selectInMarquee,
  toggleSelection,
} from 'frameable-core';
import type {
  Frame,
  Matrix,
  Modifiers,
  Point,
  SelectionMode,
  TransactionPhase,
  Viewport,
} from 'frameable-core';
import { startEdgePan } from './edgePan';
import {
  ITEM_ATTRIBUTE,
  OWNED_ELEMENT,
  clientPoint,
  distance,
  isHovering,
  isMainPress,
  readModifiers,
  startsOnInteractive,
  startsOutside,
  tryCapture,
  tryRelease,
} from './events';
import { followStrayPointer } from './strayPointer';
import type { KeyInput, PointerInput } from './events';
import { idOf } from './identity';
import { createSurface, screenSurface } from './surface';
import type { Host, SurfaceHandle } from './surface';

export type SelectionTransaction = {
  id: string;
  kind: 'select';
  phase: TransactionPhase;
  initial: readonly string[];
  selected: readonly string[];
  marquee: Frame | null;
  modifiers: Modifiers;
  source: 'pointer';
};

export type SelectionOptions<T> = {
  items: readonly T[];
  selected: readonly string[];
  onChange: (selected: string[]) => void;
  onTransaction?: ((transaction: SelectionTransaction) => void) | undefined;
  getFrame: (item: T) => Frame;
  getId?: ((item: T) => string) | undefined;
  mode?: SelectionMode | undefined;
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
  down: Modifiers;
  latest: { point: Point; modifiers: Modifiers };
  stopEdgePan: () => void;
  stopFollowing: () => void;
  unsubscribe: () => void;
  raf: number;
};

const ITEM = `[${ITEM_ATTRIBUTE}]`;
const CONTROL = '[data-frameable]';
const DEFAULT_DRAG_THRESHOLD = 3;

let selectionCounter = 0;

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

function closestInside(event: PointerInput, selector: string): Element | null {
  const currentTarget = event.currentTarget as Element;
  const match = (event.target as Element).closest(selector);
  return match && match !== currentTarget && currentTarget.contains(match) ? match : null;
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
}: Host<SelectionOptions<T>, Frame | null>): SelectionInteractions {
  let session: Session | null = null;
  let pendingPress: AbortController | null = null;

  const emit = (
    s: Session,
    phase: TransactionPhase,
    selected: readonly string[],
    marquee: Frame | null
  ) => {
    options().onTransaction?.({
      id: s.id,
      kind: 'select',
      phase,
      initial: s.base,
      selected,
      marquee,
      modifiers: s.latest.modifiers,
      source: 'pointer',
    });
  };

  const resolve = (s: Session): { ids: string[]; frame: Frame } => {
    const { items, getFrame, getId, mode } = options();
    const frame = marqueeFrame(s.start, s.latest.point);
    const hits = selectInMarquee(items, frame, getFrame, mode).map(item => idOf(item, getId));
    return { ids: combineSelection(s.base, hits, s.latest.modifiers), frame };
  };

  const surfaceAround = (element: Element): SurfaceHandle => {
    const provided = surface();
    if (provided !== screenSurface) return provided;
    return createSurface({
      element: () => element as HTMLElement,
      viewport: () => options().viewport,
    });
  };

  const commit = (ids: string[]) => {
    const { selected, onChange } = options();
    if (!sameIds(ids, selected)) onChange(ids);
  };

  const flush = () => {
    const s = session;
    if (!s) return;
    s.raf = 0;
    const { ids, frame } = resolve(s);
    setMarquee(frame);
    commit(ids);
    emit(s, 'update', ids, frame);
  };

  const schedule = (s: Session) => {
    if (s.active && !s.raf) s.raf = requestAnimationFrame(flush);
  };

  const remeasure = () => {
    const s = session;
    if (!s) return;
    s.matrix = s.surface.getMatrix();
    s.latest = { ...s.latest, point: screenToSurface(s.client, s.matrix) };
    schedule(s);
  };

  const finish = (phase: 'end' | 'cancel') => {
    const s = session;
    if (!s) return;
    if (s.raf) cancelAnimationFrame(s.raf);
    window.removeEventListener('keydown', onWindowKey);
    window.removeEventListener('keyup', onWindowKey);
    s.stopEdgePan();
    s.stopFollowing();
    s.unsubscribe();
    session = null;
    tryRelease(s.target, s.pointerId);
    setMarquee(null);
    let ids: string[];
    let frame: Frame | null = null;
    if (phase === 'cancel') ids = [...s.base];
    else if (s.active) ({ ids, frame } = resolve(s));
    else ids = s.down.shift || s.down.alt ? [...s.base] : [];
    commit(ids);
    emit(s, phase, ids, frame);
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
    if (closestInside(event, OWNED_ELEMENT)) return;
    if (startsOnInteractive(event, interactiveSelector)) return;
    event.preventDefault();
    finish('cancel');
    const target = event.currentTarget as HTMLElement;
    target.focus({ preventScroll: true });
    const currentSurface = surfaceAround(target);
    const matrix = currentSurface.getMatrix();
    const startScreen = clientPoint(event);
    const start = screenToSurface(startScreen, matrix);
    const modifiers = readModifiers(event);
    window.addEventListener('keydown', onWindowKey);
    window.addEventListener('keyup', onWindowKey);
    const s: Session = {
      id: `s${(selectionCounter += 1)}`,
      pointerId: event.pointerId,
      target,
      surface: currentSurface,
      matrix,
      startScreen,
      start,
      client: startScreen,
      base: selected,
      active: false,
      down: modifiers,
      latest: { point: start, modifiers },
      stopEdgePan: () => undefined,
      stopFollowing: followStrayPointer(target, event.pointerId, {
        move: pointerMove,
        up: pointerUp,
        cancel: pointerCancel,
      }),
      unsubscribe: currentSurface.subscribe(remeasure),
      raf: 0,
    };
    session = s;
    emit(s, 'start', selected, null);
  };

  const dragThreshold = () => options().dragThreshold ?? DEFAULT_DRAG_THRESHOLD;

  const track = (event: PointerInput): Session | null => {
    const s = session;
    if (!s || event.pointerId !== s.pointerId) return null;
    s.client = clientPoint(event);
    s.latest = { point: screenToSurface(s.client, s.matrix), modifiers: readModifiers(event) };
    if (!s.active && distance(s.startScreen, s.client) >= dragThreshold()) {
      s.active = true;
      tryCapture(s.target, s.pointerId);
      s.stopEdgePan = startEdgePan(s.surface, { start: s.startScreen, client: () => s.client });
    }
    return s;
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

  const changeOnClick = (event: PointerInput, nextSelection: () => string[]) => {
    const { pointerId } = event;
    const pressed = clientPoint(event);
    const press = new AbortController();
    const { signal } = press;
    pendingPress = press;
    const select = () => {
      if (signal.aborted) return;
      press.abort();
      commit(nextSelection());
    };
    const onPointer = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      const moved = distance(pressed, clientPoint(next));
      const dragged = moved > 0 && moved >= dragThreshold();
      if (dragged || next.type === 'pointercancel') return press.abort();
      if (next.type !== 'pointerup') return;
      window.addEventListener('pointerup', select, { signal });
      setTimeout(select);
    };
    const onKey = ({ key }: KeyboardEvent) => {
      if (key === 'Escape') press.abort();
    };
    window.addEventListener('pointermove', onPointer, { capture: true, signal });
    window.addEventListener('pointerup', onPointer, { capture: true, signal });
    window.addEventListener('pointercancel', onPointer, { capture: true, signal });
    window.addEventListener('keydown', onKey, { capture: true, signal });
  };

  const pointerDownCapture = (event: PointerInput) => {
    const { disabled, selected, items, getFrame, getId, interactiveSelector } = options();
    if (disabled || !isMainPress(event) || startsOutside(event)) return;
    pendingPress?.abort();
    if (event.shiftKey || selected.length < 2 || closestInside(event, ITEM)) return;
    if (!closestInside(event, CONTROL)?.matches('[data-frameable="move"]')) return;
    if (startsOnInteractive(event, interactiveSelector)) return;
    const matrix = surfaceAround(event.currentTarget as Element).getMatrix();
    const point = screenToSurface(clientPoint(event), matrix);
    const topmost = selectInMarquee(items, marqueeFrame(point, point), getFrame).at(-1);
    if (topmost !== undefined) changeOnClick(event, () => [idOf(topmost, getId)]);
  };

  const itemPointerDownCapture = (id: string, event: PointerInput) => {
    const { disabled, selected, onChange } = options();
    if (event.defaultPrevented || disabled || !isMainPress(event) || startsOutside(event)) return;
    pendingPress?.abort();
    if (!selected.includes(id)) onChange(event.shiftKey ? [...selected, id] : [id]);
    else if (event.shiftKey)
      changeOnClick(event, () => options().selected.filter(other => other !== id));
    else if (selected.length > 1) changeOnClick(event, () => [id]);
  };

  const selectAll = () => {
    const { items, getId } = options();
    commit(items.map(item => idOf(item, getId)));
  };

  const clear = () => commit([]);

  const focusWhenLost = (element: HTMLElement) =>
    requestAnimationFrame(() => {
      if (document.activeElement === document.body && element.isConnected)
        element.focus({ preventScroll: true });
    });

  const clearUnlessCancelling = (element: HTMLElement) => {
    const onWindowEscape = ({ key, defaultPrevented }: KeyboardEvent) => {
      if (key !== 'Escape' || defaultPrevented) return;
      clear();
      focusWhenLost(element);
    };
    window.addEventListener('keydown', onWindowEscape, { once: true });
  };

  const selectOnKeyUp = (id: string, toggles: boolean) => {
    pendingPress?.abort();
    const press = new AbortController();
    const { signal } = press;
    pendingPress = press;
    const onKeyUp = ({ key, defaultPrevented }: KeyboardEvent) => {
      if (key !== ' ') return;
      press.abort();
      if (!defaultPrevented) commit(toggles ? toggleSelection(options().selected, id) : [id]);
    };
    window.addEventListener('keyup', onKeyUp, { signal });
    window.addEventListener('blur', () => press.abort(), { signal });
  };

  const keyDown = (event: KeyInput) => {
    const { disabled, interactiveSelector } = options();
    if (disabled || session || startsOutside(event)) return;
    if (startsOnInteractive(event, interactiveSelector)) return;
    const { key, shiftKey } = event;
    if (key === 'Escape') return clearUnlessCancelling(event.currentTarget as HTMLElement);
    if (key.toLowerCase() === 'a' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      return selectAll();
    }
    const id = (event.target as Element).getAttribute(ITEM_ATTRIBUTE);
    if (key !== ' ' || id === null) return;
    event.preventDefault();
    if (!event.repeat) selectOnKeyUp(id, shiftKey);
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
