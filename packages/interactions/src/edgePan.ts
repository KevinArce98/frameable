import type { Axis, Matrix, Point } from 'frameable-core';
import { onNextFrame } from './batch';
import type { Batch } from './batch';
import { viewOf } from './dom';
import type { SurfaceHandle } from './surface';

export type EdgeDrag = {
  start: Point;
  client: () => Point;
  follow: (matrix: Matrix) => void;
  batch?: Batch | undefined;
};

export type PannedDrag = Omit<EdgeDrag, 'follow'> & {
  follow: (matrix: Matrix, previous: Matrix) => void;
};

export type EdgePanner = (drag: PannedDrag) => () => void;

type Edges = { left: number; top: number; right: number; bottom: number };

export const EDGE_MARGIN = 40;
export const EDGE_SPEED = 800;
const MAX_FRAME_MS = 50;

const panners = new WeakMap<Element, EdgePanner>();

export function registerEdgePanner(element: Element, panner: EdgePanner): () => void {
  panners.set(element, panner);
  return () => {
    if (panners.get(element) === panner) panners.delete(element);
  };
}

function pannerAround(element: Element): EdgePanner | undefined {
  const { parentElement } = element;
  if (!parentElement || isScroller(element, 'x') || isScroller(element, 'y')) return undefined;
  return panners.get(parentElement) ?? pannerAround(parentElement);
}

function shifted(inner: Matrix, outer: Matrix, previous: Matrix): Matrix {
  return { ...inner, e: inner.e + outer.e - previous.e, f: inner.f + outer.f - previous.f };
}

export function startEdgePan(surface: SurfaceHandle, drag: EdgeDrag): () => void {
  const element = surface.element();
  if (!element) return () => undefined;
  const panner = panners.get(element);
  if (panner) return panner(drag);
  if (surface.autoScrolls?.() === false) return () => undefined;
  const outerPanner = pannerAround(element);
  if (outerPanner)
    return outerPanner({
      ...drag,
      follow: (outer, previous) => drag.follow(shifted(surface.getMatrix(), outer, previous)),
    });
  return scrollAtEdges(element, drag, () => drag.follow(surface.getMatrix()));
}

export function everyFrame(
  view: Window,
  step: (seconds: number) => void,
  batch?: Batch
): () => void {
  let raf = 0;
  let previous = 0;
  const tick = (now: number) => {
    raf = onNextFrame(view, tick, batch);
    const elapsed = Math.min(now - (previous || now), MAX_FRAME_MS);
    previous = now;
    step(elapsed / 1000);
  };
  raf = onNextFrame(view, tick, batch);
  return () => view.cancelAnimationFrame(raf);
}

type Scroller = { element: Element; limit: number; pullOf: (margin: number) => Point };

function hiddenLength(node: Element, axis: Axis): number {
  return axis === 'x' ? node.scrollWidth - node.clientWidth : node.scrollHeight - node.clientHeight;
}

function isScroller(node: Element, axis: Axis): boolean {
  const { overflowX, overflowY } = getComputedStyle(node);
  const overflow = axis === 'x' ? overflowX : overflowY;
  const scrolls =
    node === node.ownerDocument.scrollingElement
      ? !/hidden|clip/.test(overflow)
      : /auto|scroll/.test(overflow);
  return scrolls && hiddenLength(node, axis) > 0;
}

function scrollersAround(element: Element, axis: Axis, drag: EdgeDrag): Scroller[] {
  const scrollers: Scroller[] = [];
  for (let node: Element | null = element; node; node = node.parentElement) {
    if (!isScroller(node, axis)) continue;
    const limit = hiddenLength(node, axis);
    scrollers.push({ element: node, limit, pullOf: createEdgePull(node, drag) });
  }
  return scrollers;
}

function scrollAtEdges(surface: Element, drag: EdgeDrag, onScroll: () => void): () => void {
  const scrollers = {
    x: scrollersAround(surface, 'x', drag),
    y: scrollersAround(surface, 'y', drag),
  };
  if (scrollers.x.length + scrollers.y.length === 0) return () => undefined;

  const scrollFirstWithRoom = (axis: Axis, seconds: number): boolean => {
    const side = axis === 'x' ? 'scrollLeft' : 'scrollTop';
    for (const { element, limit, pullOf } of scrollers[axis]) {
      const pull = pullOf(EDGE_MARGIN)[axis];
      if (!pull) continue;
      const pixels = Math.max(1, Math.round(Math.abs(pull) * EDGE_SPEED * seconds));
      const before = element[side];
      const next = Math.min(limit, Math.max(-limit, before - Math.sign(pull) * pixels));
      element.scrollTo({ [axis === 'x' ? 'left' : 'top']: next, behavior: 'instant' });
      if (element[side] !== before) return true;
    }
    return false;
  };
  return everyFrame(
    viewOf(surface),
    seconds => {
      const hasScrolled = [scrollFirstWithRoom('x', seconds), scrollFirstWithRoom('y', seconds)];
      if (hasScrolled.includes(true)) onScroll();
    },
    drag.batch
  );
}

function distancesToEdges({ x, y }: Point, element: Element): Edges {
  const rect = element.getBoundingClientRect();
  const { innerWidth, innerHeight } = viewOf(element);
  return {
    left: x - Math.max(rect.left, 0),
    top: y - Math.max(rect.top, 0),
    right: Math.min(rect.right, innerWidth) - x,
    bottom: Math.min(rect.bottom, innerHeight) - y,
  };
}

export function createEdgePull(
  element: Element,
  { start, client }: Pick<EdgeDrag, 'start' | 'client'>
) {
  const farthest = distancesToEdges(start, element);
  return (margin: number): Point => {
    const distances = distancesToEdges(client(), element);
    const pull = (edge: keyof Edges) => {
      farthest[edge] = Math.max(farthest[edge], distances[edge]);
      const depth = Math.min(margin, farthest[edge]) - distances[edge];
      return depth > 0 ? Math.min(1, depth / margin) : 0;
    };
    return { x: pull('left') - pull('right'), y: pull('top') - pull('bottom') };
  };
}
