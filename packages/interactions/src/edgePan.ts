import type { Axis, Point } from 'frameable-core';
import type { SurfaceHandle } from './surface';

export type EdgeDrag = { start: Point; client: () => Point };

export type EdgePanner = (drag: EdgeDrag) => () => void;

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

export function startEdgePan(surface: SurfaceHandle, drag: EdgeDrag): () => void {
  const element = surface.element();
  if (!element) return () => undefined;
  const panner = panners.get(element);
  if (panner) return panner(drag);
  return surface.autoScrolls?.() === false ? () => undefined : scrollAtEdges(element, drag);
}

export function everyFrame(step: (seconds: number) => void): () => void {
  let raf = 0;
  let previous = 0;
  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    const elapsed = Math.min(now - (previous || now), MAX_FRAME_MS);
    previous = now;
    step(elapsed / 1000);
  };
  raf = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(raf);
}

type Scroller = { element: Element; limit: number; pullOf: (margin: number) => Point };

function scrollersAround(element: Element, axis: Axis, drag: EdgeDrag): Scroller[] {
  const scrollers: Scroller[] = [];
  for (let node: Element | null = element; node; node = node.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(node);
    const overflow = axis === 'x' ? overflowX : overflowY;
    const scrolls =
      node === document.scrollingElement
        ? !/hidden|clip/.test(overflow)
        : /auto|scroll/.test(overflow);
    const limit =
      axis === 'x' ? node.scrollWidth - node.clientWidth : node.scrollHeight - node.clientHeight;
    if (scrolls && limit > 0)
      scrollers.push({ element: node, limit, pullOf: createEdgePull(node, drag) });
  }
  return scrollers;
}

function scrollAtEdges(surface: Element, drag: EdgeDrag): () => void {
  const scrollers = {
    x: scrollersAround(surface, 'x', drag),
    y: scrollersAround(surface, 'y', drag),
  };
  if (scrollers.x.length + scrollers.y.length === 0) return () => undefined;

  const scrollFirstWithRoom = (axis: Axis, seconds: number) => {
    const side = axis === 'x' ? 'scrollLeft' : 'scrollTop';
    for (const { element, limit, pullOf } of scrollers[axis]) {
      const pull = pullOf(EDGE_MARGIN)[axis];
      if (!pull) continue;
      const pixels = Math.max(1, Math.round(Math.abs(pull) * EDGE_SPEED * seconds));
      const before = element[side];
      const next = Math.min(limit, Math.max(-limit, before - Math.sign(pull) * pixels));
      element.scrollTo({ [axis === 'x' ? 'left' : 'top']: next, behavior: 'instant' });
      if (element[side] !== before) return;
    }
  };
  return everyFrame(seconds => {
    scrollFirstWithRoom('x', seconds);
    scrollFirstWithRoom('y', seconds);
  });
}

function distancesToEdges({ x, y }: Point, element: Element): Edges {
  const rect = element.getBoundingClientRect();
  return {
    left: x - Math.max(rect.left, 0),
    top: y - Math.max(rect.top, 0),
    right: Math.min(rect.right, window.innerWidth) - x,
    bottom: Math.min(rect.bottom, window.innerHeight) - y,
  };
}

export function createEdgePull(element: Element, { start, client }: EdgeDrag) {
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
