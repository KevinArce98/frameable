import { clampZoom } from 'frameable-core';
import type { Point } from 'frameable-core';
import { isInside } from './dom';
import { clientPoint, distance, isOnIgnored } from './events';
import { belongsToGesture, interruptPointers } from './pointerClaims';
import type { ViewportPart } from './viewportStore';

export type Contact = { pointerId: number; client: Point };

type Gesture = { contacts: readonly [Contact, Contact]; content: readonly [Point, Point] };

type TouchHost = ViewportPart & {
  onStart: () => void;
  onChange: () => void;
  onLift: (remaining: Contact) => void;
};

function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function createTouchInput({
  element,
  options,
  store,
  onStart,
  onChange,
  onLift,
}: TouchHost) {
  let touches: Contact[] = [];
  let gesture: Gesture | null = null;

  const isEnabled = () => {
    const { touch = true, disabled } = options();
    return touch && !disabled;
  };

  const start = (contacts: Gesture['contacts']) => {
    onStart();
    store.stopAnimation();
    interruptPointers(
      contacts.map(({ pointerId }) => pointerId),
      true
    );
    const [first, second] = contacts;
    gesture = {
      contacts,
      content: [store.contentUnder(first.client), store.contentUnder(second.client)],
    };
    onChange();
  };

  const follow = ({ contacts, content }: Gesture) => {
    const [first, second] = [store.toLocal(contacts[0].client), store.toLocal(contacts[1].client)];
    const spread = distance(...content);
    const zoom = spread
      ? clampZoom(distance(first, second) / spread, options())
      : store.current().zoom;
    const anchor = midpoint(...content);
    const { x, y } = midpoint(first, second);
    store.change({ zoom, pan: { x: x - anchor.x * zoom, y: y - anchor.y * zoom } });
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType !== 'touch' || !isEnabled() || !isInside(event, element)) return;
    if (gesture) return event.stopImmediatePropagation();
    if (event.isPrimary) touches = [];
    if (!isOnIgnored(event))
      touches.push({ pointerId: event.pointerId, client: clientPoint(event) });
  };

  const onPointerMove = (event: PointerEvent) => {
    const touch = touches.find(({ pointerId }) => pointerId === event.pointerId);
    if (!touch) return;
    const [first, second] = touches;
    if (!gesture && first && second) {
      if (touches.some(({ pointerId }) => belongsToGesture(pointerId))) touches = [];
      else if (isEnabled()) start([first, second]);
    }
    touch.client = clientPoint(event);
    if (!gesture) return;
    event.stopImmediatePropagation();
    follow(gesture);
  };

  const onPointerEnd = ({ pointerId }: PointerEvent) => {
    touches = touches.filter(touch => touch.pointerId !== pointerId);
    if (!gesture?.contacts.some(contact => contact.pointerId === pointerId)) return;
    gesture = null;
    const [remaining] = touches;
    if (remaining) onLift(remaining);
    onChange();
  };

  const onTouchStart = (event: TouchEvent) => {
    if (event.touches.length > 1 && isEnabled() && !isOnIgnored(event)) event.preventDefault();
  };

  return {
    onPointerDown,
    onPointerMove,
    onPointerEnd,
    onTouchStart,
    isActive: () => gesture !== null,
    letGo: () => {
      touches = [];
      gesture = null;
    },
  };
}
