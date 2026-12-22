import { describe, expect, it } from 'vitest';
import {
  apply,
  clampZoom,
  fitViewport,
  fromViewport,
  screenToSurface,
  surfaceToScreen,
  zoomAround,
} from '../src';
import type { Frame, Viewport } from '../src';

const frame = (x: number, y: number, width: number, height: number, rotation = 0): Frame => ({
  x,
  y,
  width,
  height,
  rotation,
});

describe('clampZoom', () => {
  it('keeps a zoom inside the default and the given limits', () => {
    expect([0.01, 1, 50].map(zoom => clampZoom(zoom))).toEqual([0.1, 1, 8]);
    expect([0.1, 1, 50].map(zoom => clampZoom(zoom, { minZoom: 0.5, maxZoom: 2 }))).toEqual([
      0.5, 1, 2,
    ]);
  });
});

describe('zoomAround', () => {
  it.each<Viewport>([{}, { zoom: 0.5 }, { zoom: 3, pan: { x: -120, y: 45 } }])(
    'keeps the content under the anchor in place from %j',
    viewport => {
      const anchor = { x: 310, y: 170 };
      const content = screenToSurface(anchor, fromViewport(viewport));
      const next = zoomAround(viewport, 2.5, anchor);
      const moved = surfaceToScreen(content, fromViewport(next));
      expect(next.zoom).toBe(2.5);
      expect(moved.x).toBeCloseTo(anchor.x);
      expect(moved.y).toBeCloseTo(anchor.y);
    }
  );
});

describe('fitViewport', () => {
  const size = { width: 800, height: 600 };

  it('centers a frame and fills the tighter axis', () => {
    const viewport = fitViewport(frame(100, 100, 400, 100), size, { padding: 40 });
    expect(viewport?.zoom).toBeCloseTo(1.8);
    const middle = apply(fromViewport(viewport ?? {}), { x: 300, y: 150 });
    expect(middle.x).toBeCloseTo(400);
    expect(middle.y).toBeCloseTo(300);
  });

  it('covers several frames, rotated ones included', () => {
    const viewport = fitViewport([frame(0, 0, 100, 100), frame(300, 0, 200, 100, 90)], size);
    const topLeft = apply(fromViewport(viewport ?? {}), { x: 0, y: -50 });
    const bottomRight = apply(fromViewport(viewport ?? {}), { x: 450, y: 150 });
    expect(topLeft.x).toBeCloseTo(0);
    expect(bottomRight.x).toBeCloseTo(800);
    expect(topLeft.y).toBeGreaterThanOrEqual(0);
    expect(bottomRight.y).toBeLessThanOrEqual(600);
  });

  it('respects the limits, also with an empty frame or no room left', () => {
    expect(fitViewport(frame(0, 0, 10, 10), size)?.zoom).toBe(8);
    expect(fitViewport(frame(0, 0, 10, 10), size, { maxZoom: 1 })?.zoom).toBe(1);
    expect(fitViewport(frame(5, 5, 0, 0), size, { maxZoom: 2 })).toEqual({
      zoom: 2,
      pan: { x: 390, y: 290 },
    });
    expect(fitViewport(frame(0, 0, 100, 100), size, { padding: 500 })?.zoom).toBe(0.1);
  });

  it('has nothing to fit without frames', () => {
    expect(fitViewport([], size)).toBeNull();
  });
});
