import type { Modifiers, Point } from 'frameable-core';
import { composedElements, elementsInside, matchesAny } from './dom';
import type { EventOrigin } from './dom';

type ModifierKeys = {
  readonly shiftKey: boolean;
  readonly altKey: boolean;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
};

export type FocusInput = EventOrigin;

export type KeyInput = FocusInput &
  ModifierKeys & {
    readonly key: string;
    readonly code?: string;
    readonly repeat: boolean;
    readonly defaultPrevented: boolean;
    preventDefault(): void;
    getModifierState?(key: string): boolean;
  };

export type PointerInput = FocusInput &
  ModifierKeys & {
    readonly pointerId: number;
    readonly pointerType: string;
    readonly isPrimary: boolean;
    readonly button: number;
    readonly buttons: number;
    readonly clientX: number;
    readonly clientY: number;
    readonly defaultPrevented: boolean;
    preventDefault(): void;
    stopPropagation(): void;
  };

export const INTERACTIVE =
  'input, textarea, select, button, a, [contenteditable]:not([contenteditable="false"]), [data-frameable-ignore]';

const PRESSABLE = 'button, a';

const IGNORED = '[data-frameable-ignore]';

export const EDITABLE = '[contenteditable]:not([contenteditable="false"])';

export const ITEM_ATTRIBUTE = 'data-frameable-item';

const DISABLED_ATTRIBUTE = 'data-frameable-disabled';

export const OWNED_ELEMENT = `[${ITEM_ATTRIBUTE}], [data-frameable]`;

export const LIVE_CONTROL = `[data-frameable]:not([${DISABLED_ATTRIBUTE}])`;

export const KEYS_ATTRIBUTE = 'data-frameable-keys';

export function isOnIgnored(event: Event): boolean {
  return matchesAny(composedElements(event), IGNORED);
}

export function pressesContent(elements: readonly Element[]): boolean {
  const isPressableFrame = (element: Element) =>
    element.matches(OWNED_ELEMENT) && element.matches(PRESSABLE) && !element.matches(IGNORED);
  return matchesAny(
    elements.filter(element => !isPressableFrame(element)),
    INTERACTIVE
  );
}

export const NO_MODIFIERS: Modifiers = { shift: false, alt: false, meta: false, ctrl: false };

export function readModifiers(event: ModifierKeys): Modifiers {
  return { shift: event.shiftKey, alt: event.altKey, meta: event.metaKey, ctrl: event.ctrlKey };
}

export function listenForKeys(view: Window, listener: (event: KeyboardEvent) => void): () => void {
  view.addEventListener('keydown', listener, true);
  view.addEventListener('keyup', listener, true);
  return () => {
    view.removeEventListener('keydown', listener, true);
    view.removeEventListener('keyup', listener, true);
  };
}

const KEYS_BY_CODE: Record<string, string> = {
  Equal: '=',
  Minus: '-',
  BracketLeft: '[',
  BracketRight: ']',
};

export function shortcutKey({ key, code = '' }: { key: string; code?: string }): string {
  if (key.length !== 1 || key.charCodeAt(0) < 128) return key;
  return (
    KEYS_BY_CODE[code] ?? /^(?:Key|Digit|Numpad)([A-Z0-9])$/.exec(code)?.[1]?.toLowerCase() ?? key
  );
}

export function isTypedWithAltGraph(event: Pick<KeyInput, 'getModifierState'>): boolean {
  return event.getModifierState?.('AltGraph') ?? false;
}

export function hasCommandKey({ altKey, metaKey, ctrlKey }: ModifierKeys): boolean {
  return altKey || metaKey || ctrlKey;
}

export function sameModifiers(a: Modifiers, b: Modifiers): boolean {
  return a.shift === b.shift && a.alt === b.alt && a.meta === b.meta && a.ctrl === b.ctrl;
}

export function clientPoint(event: { clientX: number; clientY: number }): Point {
  return { x: event.clientX, y: event.clientY };
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function startsOutside({ target, currentTarget }: FocusInput): boolean {
  return !(currentTarget as Node).contains(target as Node);
}

function opensContextMenu({ pointerType, ctrlKey }: PointerInput): boolean {
  return ctrlKey && pointerType === 'mouse' && /mac/i.test(navigator.platform);
}

export function isMainPress(event: PointerInput): boolean {
  return event.button === 0 && !event.defaultPrevented && !opensContextMenu(event);
}

export function isHovering({ pointerType, buttons }: PointerInput): boolean {
  return (pointerType === 'mouse' || pointerType === 'pen') && buttons === 0;
}

function startsOn(event: FocusInput, selector: string): boolean {
  const host = event.currentTarget as Element;
  if (event.target === host) return false;
  const holdsContent = host.matches(selector) && !host.matches(PRESSABLE);
  return holdsContent || matchesAny(elementsInside(event), selector);
}

export function startsOnIgnored(event: FocusInput): boolean {
  return startsOn(event, IGNORED);
}

export function startsOnInteractive(
  event: FocusInput,
  selector: string | false = INTERACTIVE
): boolean {
  return startsOnIgnored(event) || (selector ? startsOn(event, selector) : false);
}

export function tryCapture(element: Element, pointerId: number): void {
  try {
    element.setPointerCapture(pointerId);
  } catch {}
}

export function tryRelease(element: Element, pointerId: number): void {
  try {
    element.releasePointerCapture(pointerId);
  } catch {}
}
