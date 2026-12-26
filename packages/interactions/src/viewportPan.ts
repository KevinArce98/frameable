import { addSample } from 'frameable-core';
import type { Point, PointSample } from 'frameable-core';
import { swallowClickAfter } from './clicks';
import { DRAG_THRESHOLD } from './defaults';
import { composedElements, isInside, matchesAny } from './dom';
import {
  INTERACTIVE,
  clientPoint,
  distance,
  isHovering,
  isMainPress,
  pressesContent,
  tryCapture,
  tryRelease,
} from './events';
import { endGlides } from './inertia';
import { claimPointer, slackOf, yieldToPan } from './pointerClaims';
import type { ViewportPart } from './viewportStore';

type Press = { pointerId: number; start: Point; isExclusive: boolean };

type Grab = Press & {
  content: Point | null;
  samples: PointSample[];
  releaseClaim: () => void;
};

const TEXT_ENTRY =
  'input:not([type="checkbox"], [type="radio"], [type="button"]), textarea, select, [contenteditable]:not([contenteditable="false"])';

export function createPanInput({
  element,
  options,
  store,
  onChange,
}: ViewportPart & { onChange: () => void }) {
  let grab: Grab | null = null;
  let isSpaceHeld = false;
  let hasSpacePanned = false;

  const release = () => {
    if (grab?.content) tryRelease(element, grab.pointerId);
    grab?.releaseClaim();
    grab = null;
    onChange();
  };

  const start = (press: Press) => {
    grab = {
      ...press,
      content: store.contentUnder(press.start),
      samples: [],
      releaseClaim: claimPointer(press.pointerId, { cancel: release }),
    };
    tryCapture(element, press.pointerId);
    onChange();
  };

  const pansOnDrag = (event: PointerEvent) => {
    const { panOnDrag = false, touch = true } = options();
    if (!panOnDrag || !isMainPress(event)) return false;
    if (event.pointerType === 'touch' && !touch) return false;
    if (panOnDrag === 'background' && (event.shiftKey || event.altKey)) return false;
    const path = composedElements(event);
    return !pressesContent(path.slice(0, path.indexOf(element)));
  };

  const onPointerDown = (event: PointerEvent) => {
    const { pointerId, button } = event;
    if (options().disabled || !isInside(event, element)) return;
    store.stopAnimation();
    if (grab && grab.pointerId !== pointerId) {
      if (grab.isExclusive) event.stopImmediatePropagation();
      return;
    }
    release();
    const pansAtOnce = button === 1 || (button === 0 && isSpaceHeld);
    if (!pansAtOnce && !pansOnDrag(event)) return;
    const isExclusive = pansAtOnce || options().panOnDrag === true;
    const press = { pointerId, start: clientPoint(event), isExclusive };
    if (isExclusive) event.stopImmediatePropagation();
    endGlides();
    hasSpacePanned = isSpaceHeld;
    if (pansAtOnce) return start(press);
    grab = { ...press, content: null, samples: [], releaseClaim: () => undefined };
    onChange();
  };

  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerId !== grab?.pointerId) return;
    if (isHovering(event)) return release();
    if (grab.isExclusive) event.stopImmediatePropagation();
    if (!grab.content) {
      const traveled = distance(grab.start, clientPoint(event));
      if (traveled < DRAG_THRESHOLD || traveled <= slackOf(grab.pointerId)) return;
      if (!yieldToPan(grab.pointerId)) return release();
      start(grab);
    }
    if (!grab.content) return;
    const client = clientPoint(event);
    grab.samples = addSample(grab.samples, { ...client, time: performance.now() });
    const { zoom } = store.current();
    const { x, y } = store.toLocal(client);
    store.change({ zoom, pan: { x: x - grab.content.x * zoom, y: y - grab.content.y * zoom } });
  };

  const onPointerEnd = (event: PointerEvent) => {
    if (event.pointerId !== grab?.pointerId) return;
    if (grab.isExclusive) event.stopImmediatePropagation();
    if (event.button === 0 && grab.content)
      swallowClickAfter({ pointerId: grab.pointerId, buttons: 0 }, element);
    const { samples } = grab;
    release();
    if (event.type === 'pointerup') store.glideOn(samples);
  };

  const onMouseDown = (event: MouseEvent) => {
    if (!grab?.isExclusive || !isInside(event, element)) return;
    if (grab.content) event.preventDefault();
    event.stopImmediatePropagation();
  };

  const keepStillWhileGrabbed = (event: Event) => {
    if (grab && event.cancelable) event.preventDefault();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== ' ' || options().disabled) return;
    const focused = composedElements(event);
    if (focused.length === 0 || matchesAny(focused, TEXT_ENTRY)) return;
    const wouldScroll = !matchesAny(focused, INTERACTIVE);
    if (wouldScroll && (isInside(event, element) || element.matches(':hover')))
      event.preventDefault();
    if (isSpaceHeld) return;
    isSpaceHeld = true;
    hasSpacePanned = false;
    onChange();
  };

  const onKeyUp = (event: KeyboardEvent) => {
    const releasesSpace = event.key === ' ' || event.key === 'Meta';
    if (!isSpaceHeld || !releasesSpace) return;
    if (hasSpacePanned) event.preventDefault();
    isSpaceHeld = false;
    onChange();
  };

  return {
    start,
    release,
    onPointerDown,
    onPointerMove,
    onPointerEnd,
    onMouseDown,
    keepStillWhileGrabbed,
    onKeyDown,
    onKeyUp,
    isPanning: () => grab !== null && (grab.isExclusive || grab.content !== null),
    isReady: () => isSpaceHeld,
    letGo: () => {
      isSpaceHeld = false;
      release();
    },
  };
}
