import { describe, expect, it, vi } from 'vitest';
import { screenToSurface } from 'frameable-core';
import { identity } from 'frameable-core/internal';
import type { Matrix, Viewport } from 'frameable-core';
import { createSurface, measureSurface } from '../src';
import { invert } from '../../core/src/matrix';

const ROTATED = 'matrix(0.6, 0.8, -0.8, 0.6, 0, 0)';
const ROTATED_3D = 'matrix3d(0.6, 0.8, 0, 0, -0.8, 0.6, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)';
const TURNED: Matrix = { a: 0.6, b: 0.8, c: -0.8, d: 0.6, e: 130, f: 30 };

type Layout = {
  rect: { left: number; top: number; width: number; height: number };
  size?: { width: number; height: number };
  border?: { left: number; top: number };
  scroll?: { left: number; top: number };
};

type Style = Record<string, string>;

function styled(style: Style): HTMLElement {
  const element = document.createElement('div');
  Object.assign(element.style, style);
  return element;
}

function layOut(
  element: Element,
  {
    rect,
    size = { width: 200, height: 100 },
    border = { left: 0, top: 0 },
    scroll = { left: 0, top: 0 },
  }: Layout
) {
  element.getBoundingClientRect = () => rect as DOMRect;
  const values = {
    offsetWidth: size.width,
    offsetHeight: size.height,
    clientLeft: border.left,
    clientTop: border.top,
    scrollLeft: scroll.left,
    scrollTop: scroll.top,
  };
  for (const [name, value] of Object.entries(values))
    Object.defineProperty(element, name, { configurable: true, value });
}

function measure(
  layout: Layout,
  { around = [], own = {}, viewport }: { around?: Style[]; own?: Style; viewport?: Viewport } = {}
): Matrix {
  const surface = styled(own);
  layOut(surface, layout);
  const outermost = around
    .map(styled)
    .reduceRight((inner, outer) => (outer.append(inner), outer), surface);
  document.body.append(outermost);
  return measureSurface(surface, viewport);
}

function expectMatrix(actual: Matrix, expected: Matrix) {
  for (const entry of ['a', 'b', 'c', 'd', 'e', 'f'] as const)
    expect(actual[entry], entry).toBeCloseTo(expected[entry], 9);
}

describe('measureSurface', () => {
  it('uses only the viewport when there is no element', () => {
    expect(measureSurface(null, undefined)).toEqual(identity);
    const viewport = { zoom: 2, pan: { x: 30, y: 40 } };
    expect(measureSurface(null, viewport)).toEqual({ a: 2, b: 0, c: 0, d: 2, e: 30, f: 40 });
  });

  it('returns the exact rect offset without transforms', () => {
    const matrix = measure({ rect: { left: 12.5, top: 40.25, width: 200, height: 100 } });
    expect(matrix).toEqual({ ...identity, e: 12.5, f: 40.25 });
  });

  it.each<[string, Style[]]>([
    ['a scaled ancestor', [{ transform: 'matrix(1.5, 0, 0, 0.5, 10, 10)' }]],
    ['CSS zoom', []],
  ])('returns the exact rect scale under %s', (_, around) => {
    const matrix = measure({ rect: { left: 5, top: 6, width: 300, height: 50 } }, { around });
    expect(matrix).toEqual({ a: 1.5, b: 0, c: 0, d: 0.5, e: 5, f: 6 });
  });

  it('ignores the rounding of a size with decimals', () => {
    const size = { width: 233, height: 172 };
    const [width, height] = [233.4, 172.4];
    expect(measure({ rect: { left: 0, top: 0, width, height }, size })).toEqual(identity);
    const turned = {
      left: 0,
      top: 0,
      width: 0.6 * width + 0.8 * height,
      height: 0.8 * width + 0.6 * height,
    };
    const matrix = measure({ rect: turned, size }, { around: [{ transform: ROTATED }] });
    expect(Math.hypot(matrix.a, matrix.b)).toBeCloseTo(1, 12);
  });

  it('starts at the padding box, after the scroll, scaled with the surface', () => {
    const rect = { left: 10, top: 20, width: 400, height: 200 };
    const scrolled = measure({ rect, scroll: { left: 30, top: 50 } });
    expect(scrolled).toEqual({ a: 2, b: 0, c: 0, d: 2, e: -50, f: -80 });
    const bordered = measure({ rect, border: { left: 20, top: 5 } });
    expect(bordered).toEqual({ a: 2, b: 0, c: 0, d: 2, e: 50, f: 30 });
    expect(screenToSurface({ x: 250, y: 230 }, bordered)).toEqual({ x: 100, y: 100 });
  });

  it('composes the viewport after border and scroll', () => {
    const layout = {
      rect: { left: 10, top: 20, width: 400, height: 200 },
      border: { left: 20, top: 5 },
      scroll: { left: 0, top: 50 },
    };
    const matrix = measure(layout, { viewport: { zoom: 3, pan: { x: 7, y: 8 } } });
    expect(matrix).toEqual({ a: 6, b: 0, c: 0, d: 6, e: 64, f: -54 });
  });

  it.each<[string, { around?: Style[]; own?: Style }]>([
    ['an ancestor with a matrix', { around: [{ transform: ROTATED }] }],
    ['an ancestor with a 3d matrix', { around: [{ transform: ROTATED_3D }] }],
    ['its own transform', { own: { transform: ROTATED } }],
  ])('follows %s', (_, styles) => {
    const layout = { rect: { left: 50, top: 30, width: 200, height: 220 } };
    expectMatrix(measure(layout, styles), TURNED);
  });

  it('applies border, scroll and viewport along the rotated axes', () => {
    const layout = {
      rect: { left: 50, top: 30, width: 200, height: 220 },
      border: { left: 20, top: 10 },
      scroll: { left: 0, top: 50 },
    };
    const viewport = { zoom: 2, pan: { x: 10, y: 0 } };
    const matrix = measure(layout, { around: [{ transform: ROTATED }], viewport });
    expectMatrix(matrix, { a: 1.2, b: 1.6, c: -1.6, d: 1.2, e: 180, f: 30 });
  });

  it('recovers CSS zoom under a rotated ancestor', () => {
    const layout = { rect: { left: 50, top: 30, width: 100, height: 110 } };
    const matrix = measure(layout, { around: [{ transform: ROTATED }] });
    expectMatrix(matrix, { a: 0.3, b: 0.4, c: -0.4, d: 0.3, e: 90, f: 30 });
  });

  it('multiplies nested ancestors from the outside in', () => {
    const around = [{ transform: 'matrix(2, 0, 0, 1, 0, 0)' }, { transform: ROTATED }];
    const matrix = measure({ rect: { left: 0, top: 0, width: 400, height: 220 } }, { around });
    expectMatrix(matrix, { a: 1.2, b: 0.8, c: -1.6, d: 0.6, e: 160, f: 0 });
  });

  it('applies the rotate property before the scale property', () => {
    const around = [{ rotate: '90deg', scale: '2 3' }];
    const matrix = measure({ rect: { left: 0, top: 0, width: 300, height: 400 } }, { around });
    expectMatrix(matrix, { a: 0, b: 2, c: -3, d: 0, e: 300, f: 0 });
  });

  it('measures an svg element, which has no offset size', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.getBoundingClientRect = () => ({ left: 50, top: 30, width: 200, height: 220 }) as DOMRect;
    Object.defineProperty(svg, 'clientWidth', { value: 200 });
    Object.defineProperty(svg, 'clientHeight', { value: 100 });
    const turned = styled({ transform: ROTATED });
    turned.append(svg);
    document.body.append(turned);
    expectMatrix(measureSurface(svg as Element as HTMLElement, undefined), TURNED);
  });

  it('crosses a shadow root through its host', () => {
    const host = styled({ transform: ROTATED });
    const surface = styled({});
    layOut(surface, { rect: { left: 50, top: 30, width: 200, height: 220 } });
    host.attachShadow({ mode: 'open' }).append(surface);
    document.body.append(host);
    expectMatrix(measureSurface(surface, undefined), TURNED);
  });

  it.each([
    ['without transforms', 'none', 0],
    ['under a rotated ancestor', ROTATED, 0],
    ['under a collapsed ancestor', 'matrix(0, 0, 0, 0, 0, 0)', 0],
    ['of a size that an ancestor collapses', 'matrix(0, 0, 0, 0, 0, 0)', 100],
  ])('stays finite and invertible for an element %s', (_, transform, length) => {
    const layout = {
      rect: { left: 5, top: 6, width: 0, height: 0 },
      size: { width: length, height: length },
    };
    const matrix = measure(layout, { around: [{ transform }] });
    expect(Object.values(invert(matrix)).every(Number.isFinite)).toBe(true);
    if (length === 0) expect(matrix).toMatchObject({ e: 5, f: 6 });
  });
});

describe('the scroll at the edges of a surface', () => {
  it('is on unless the app says something else', () => {
    const surfaceWith = (autoScroll?: () => boolean | undefined) =>
      createSurface({
        element: () => null,
        viewport: vi.fn<() => undefined>(),
        ...(autoScroll ? { autoScroll } : {}),
      });
    expect(surfaceWith().autoScrolls?.()).toBe(true);
    expect(surfaceWith(() => undefined).autoScrolls?.()).toBe(true);
    expect(surfaceWith(() => false).autoScrolls?.()).toBe(false);
  });
});
