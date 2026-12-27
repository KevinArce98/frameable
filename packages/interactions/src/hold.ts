import { viewOf } from './dom';
import { clientPoint, distance } from './events';
import type { PointerInput } from './events';
import { claimPointer, endPresses } from './pointerClaims';

export type Press = Pick<
  PointerInput,
  | 'pointerId'
  | 'buttons'
  | 'clientX'
  | 'clientY'
  | 'shiftKey'
  | 'altKey'
  | 'metaKey'
  | 'ctrlKey'
  | 'currentTarget'
>;

export type Hold = {
  wait: (event: PointerInput, delay: number, begin: (press: Press) => void) => void;
  isWaiting: () => boolean;
  cancel: () => void;
};

export type TouchStyle = {
  touchAction?: 'none';
  userSelect?: 'none';
  WebkitUserSelect?: 'none';
  WebkitTouchCallout?: 'none';
};

const TOLERANCE = 5;

export function touchStyle({
  disabled,
  pressDelay = 0,
}: {
  disabled?: boolean | undefined;
  pressDelay?: number | undefined;
}): TouchStyle {
  if (disabled) return {};
  if (!(pressDelay > 0)) return { touchAction: 'none' };
  return { userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none' };
}

export function delayFor({ pointerType }: PointerInput, pressDelay = 0): number {
  return pointerType === 'touch' || pointerType === 'pen' ? Math.max(pressDelay, 0) : 0;
}

function pressOf(event: PointerInput): Press {
  const { pointerId, buttons, clientX, clientY, currentTarget } = event;
  const { shiftKey, altKey, metaKey, ctrlKey } = event;
  return {
    pointerId,
    buttons,
    clientX,
    clientY,
    currentTarget,
    shiftKey,
    altKey,
    metaKey,
    ctrlKey,
  };
}

export function createHold(): Hold {
  let drop: (() => void) | null = null;

  const wait: Hold['wait'] = (event, delay, begin) => {
    drop?.();
    const { pointerId } = event;
    const view = viewOf(event.currentTarget as Element);
    const listeners = new AbortController();
    const { signal } = listeners;
    const pressed = clientPoint(event);
    let press = pressOf(event);
    let isHeld = false;

    const stopWaiting = () => {
      view.clearTimeout(timer);
      releaseClaim();
      drop = null;
    };
    const dropPress = () => {
      stopWaiting();
      listeners.abort();
    };
    const timer = view.setTimeout(() => {
      stopWaiting();
      endPresses(pointerId);
      isHeld = true;
      begin(press);
    }, delay);
    const releaseClaim = claimPointer(pointerId, {
      cancel: dropPress,
      isPress: true,
      slack: TOLERANCE,
    });
    drop = dropPress;

    const letPageMove = () => view.setTimeout(() => listeners.abort());

    const onPointer = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      const isMove = next.type === 'pointermove';
      if (isHeld) {
        if (!isMove) letPageMove();
      } else if (!isMove || distance(pressed, clientPoint(next)) > TOLERANCE) dropPress();
      else press = { ...press, clientX: next.clientX, clientY: next.clientY };
    };
    const keepPageStill = (next: Event) => {
      if (!isHeld) return;
      if (next.cancelable) next.preventDefault();
      if ((next as Partial<TouchEvent>).touches?.length === 0) letPageMove();
    };
    for (const type of ['pointermove', 'pointerup', 'pointercancel'] as const)
      view.addEventListener(type, onPointer, { capture: true, signal });
    for (const node of [view, event.target])
      for (const type of ['touchmove', 'touchend', 'touchcancel'])
        node?.addEventListener(type, keepPageStill, { passive: false, signal });
    view.addEventListener('contextmenu', next => next.preventDefault(), { capture: true, signal });
  };

  return { wait, isWaiting: () => drop !== null, cancel: () => drop?.() };
}
