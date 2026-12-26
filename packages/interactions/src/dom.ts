type Dispatched = { composedPath?(): EventTarget[] };

export type EventOrigin = Dispatched & {
  readonly target: EventTarget | null;
  readonly currentTarget: EventTarget | null;
  readonly nativeEvent?: Dispatched;
};

const isElement = (node: EventTarget): node is Element => 'matches' in node;

export function viewOf(node: Node | null | undefined): Window {
  return node?.ownerDocument?.defaultView ?? window;
}

export function composedParent(node: Element): Element | null {
  return (
    node.assignedSlot ??
    node.parentElement ??
    (node.parentNode as Partial<ShadowRoot> | null)?.host ??
    null
  );
}

export function composedAncestors(node: Element | null): Element[] {
  const ancestors: Element[] = [];
  for (let current = node; current; current = composedParent(current)) ancestors.push(current);
  return ancestors;
}

function ancestorsOf(node: Node | null): Node[] {
  const ancestors: Node[] = [];
  for (let current = node; current; current = current.parentNode) ancestors.push(current);
  return ancestors;
}

function pathOf(event: EventOrigin): readonly EventTarget[] {
  const path = (event.nativeEvent ?? event).composedPath?.() ?? [];
  return path.length > 0 ? path : ancestorsOf(event.target as Node | null);
}

export function composedElements(event: EventOrigin): Element[] {
  return pathOf(event).filter(isElement);
}

export function isInside(event: Event, element: Element): boolean {
  return event.composedPath().includes(element);
}

export function elementsInside(event: EventOrigin): Element[] {
  const elements = composedElements(event);
  const end = elements.indexOf(event.currentTarget as Element);
  return end === -1 ? elements : elements.slice(0, end);
}

export function matchesAny(elements: readonly Element[], selector: string): boolean {
  return elements.some(element => element.matches(selector));
}

export function focusQuietly(target: EventTarget | null): void {
  (target as Partial<HTMLOrSVGElement> | null)?.focus?.({ preventScroll: true });
}
