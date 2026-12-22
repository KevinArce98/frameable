import type { Point } from 'frameable-core';
import type { SurfaceHandle } from './surface';

export type EdgeDrag = { start: Point; client: () => Point };

export type EdgePanner = (drag: EdgeDrag) => () => void;

type Edges = { left: number; top: number; right: number; bottom: number };

const panners = new WeakMap<Element, EdgePanner>();

export function registerEdgePanner(element: Element, panner: EdgePanner): () => void {
  panners.set(element, panner);
  return () => {
    if (panners.get(element) === panner) panners.delete(element);
  };
}

export function startEdgePan(surface: SurfaceHandle, drag: EdgeDrag): () => void {
  const element = surface.element();
  const panner = element ? panners.get(element) : undefined;
  return panner ? panner(drag) : () => undefined;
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
