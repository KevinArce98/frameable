import { fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Surface, identity, measureSurface, screenToSurface } from '../src';
import { invert } from '../../core/src/matrix';
import type { Matrix, SurfaceHandle, SurfaceProps } from '../src';

const ROTATED = 'matrix(0.6, 0.8, -0.8, 0.6, 0, 0)';
const ROTATED_3D = 'matrix3d(0.6, 0.8, 0, 0, -0.8, 0.6, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)';

type Layout = {
  rect: { left: number; top: number; width: number; height: number };
  size?: { width: number; height: number };
  border?: { left: number; top: number };
  scroll?: { left: number; top: number };
};

function mockLayout(
  element: HTMLElement,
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
  for (const [name, value] of Object.entries(values)) {
    Object.defineProperty(element, name, { configurable: true, value });
  }
}

function measure(
  layout: Layout,
  {
    wrap = surface => surface,
    ...props
  }: SurfaceProps & { wrap?: (surface: ReactNode) => ReactNode } = {}
): Matrix {
  const ref = createRef<SurfaceHandle>();
  render(wrap(<Surface ref={ref} {...props} />));
  const handle = ref.current as SurfaceHandle;
  mockLayout(handle.element() as HTMLElement, layout);
  return handle.getMatrix();
}

const inside = (style: CSSProperties) => (surface: ReactNode) => <div style={style}>{surface}</div>;

function expectMatrix(actual: Matrix, expected: Matrix) {
  for (const key of ['a', 'b', 'c', 'd', 'e', 'f'] as const) {
    expect(actual[key], key).toBeCloseTo(expected[key], 9);
  }
}

describe('Surface', () => {
  it('forwards div props and keeps the positioning style overridable', () => {
    const onClick = vi.fn();
    render(
      <Surface
        data-testid="surface"
        className="canvas"
        aria-label="Canvas"
        style={{ width: 300 }}
        onClick={onClick}
      >
        <span data-testid="child" />
      </Surface>
    );
    const element = screen.getByTestId('surface');
    screen.getByTestId('child').click();
    expect(element.className).toBe('canvas');
    expect(element.getAttribute('aria-label')).toBe('Canvas');
    expect(element.style.position).toBe('relative');
    expect(element.style.width).toBe('300px');
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('reads the latest viewport through a stable handle', () => {
    const ref = createRef<SurfaceHandle>();
    const { rerender } = render(<Surface ref={ref} viewport={{ zoom: 2 }} />);
    const handle = ref.current;
    expect(handle?.getMatrix().a).toBe(2);
    rerender(<Surface ref={ref} viewport={{ zoom: 3 }} />);
    expect(ref.current).toBe(handle);
    expect(handle?.getMatrix().a).toBe(3);
  });
});

describe('measureSurface', () => {
  it('uses only the viewport when there is no element', () => {
    expect(measureSurface(null, undefined)).toEqual(identity);
    expect(measureSurface(null, { zoom: 2, pan: { x: 5, y: 6 } })).toEqual({
      a: 2,
      b: 0,
      c: 0,
      d: 2,
      e: 5,
      f: 6,
    });
  });

  it('returns the exact rect offset without transforms', () => {
    const rect = { left: 10.1, top: 20.7, width: 200, height: 100 };
    expect(measure({ rect })).toEqual({ a: 1, b: 0, c: 0, d: 1, e: 10.1, f: 20.7 });
  });

  it('returns the exact rect scale under a scaled ancestor', () => {
    const rect = { left: 10.1, top: 20.7, width: 400, height: 200 };
    expect(measure({ rect }, { wrap: inside({ transform: 'matrix(2, 0, 0, 2, 0, 0)' }) })).toEqual({
      a: 2,
      b: 0,
      c: 0,
      d: 2,
      e: 10.1,
      f: 20.7,
    });
  });

  it('returns the exact rect scale under CSS zoom', () => {
    const rect = { left: 10.1, top: 20.7, width: 120, height: 60 };
    expect(measure({ rect })).toEqual({ a: 0.6, b: 0, c: 0, d: 0.6, e: 10.1, f: 20.7 });
  });

  it('ignores the rounding of a size with decimals', () => {
    const size = { width: 233, height: 172 };
    const rect = { left: 0, top: 0, width: 233.4, height: 172.4 };
    expect(measure({ rect, size })).toMatchObject({ a: 1, d: 1 });
    const turned = {
      ...rect,
      width: 0.6 * rect.width + 0.8 * rect.height,
      height: 0.8 * rect.width + 0.6 * rect.height,
    };
    const matrix = measure({ rect: turned, size }, { wrap: inside({ transform: ROTATED }) });
    expect(Math.hypot(matrix.a, matrix.b)).toBeCloseTo(1, 12);
  });

  it('subtracts the scroll offset', () => {
    const matrix = measure({
      rect: { left: 10, top: 20, width: 200, height: 100 },
      scroll: { left: 30, top: 50 },
    });
    expect(screenToSurface({ x: 80, y: 70 }, matrix)).toEqual({ x: 100, y: 100 });
  });

  it('starts at the padding box, scaled with the surface', () => {
    const matrix = measure({
      rect: { left: 10, top: 20, width: 400, height: 200 },
      border: { left: 20, top: 5 },
    });
    expect(screenToSurface({ x: 250, y: 230 }, matrix)).toEqual({ x: 100, y: 100 });
  });

  it('composes the viewport after border and scroll', () => {
    const matrix = measure(
      {
        rect: { left: 10, top: 20, width: 400, height: 200 },
        border: { left: 20, top: 5 },
        scroll: { left: 0, top: 50 },
      },
      { viewport: { zoom: 3, pan: { x: 7, y: 8 } } }
    );
    expect(matrix).toEqual({ a: 6, b: 0, c: 0, d: 6, e: 64, f: -54 });
  });

  it.each([ROTATED, ROTATED_3D])('follows an ancestor with %s', transform => {
    const matrix = measure(
      { rect: { left: 50, top: 30, width: 200, height: 220 } },
      { wrap: inside({ transform }) }
    );
    expectMatrix(matrix, { a: 0.6, b: 0.8, c: -0.8, d: 0.6, e: 130, f: 30 });
  });

  it('applies border, scroll and viewport along the rotated axes', () => {
    const matrix = measure(
      {
        rect: { left: 50, top: 30, width: 200, height: 220 },
        border: { left: 20, top: 10 },
        scroll: { left: 0, top: 50 },
      },
      { wrap: inside({ transform: ROTATED }), viewport: { zoom: 2, pan: { x: 10, y: 0 } } }
    );
    expectMatrix(matrix, { a: 1.2, b: 1.6, c: -1.6, d: 1.2, e: 180, f: 30 });
  });

  it('recovers CSS zoom under a rotated ancestor', () => {
    const matrix = measure(
      { rect: { left: 50, top: 30, width: 100, height: 110 } },
      { wrap: inside({ transform: ROTATED }) }
    );
    expectMatrix(matrix, { a: 0.3, b: 0.4, c: -0.4, d: 0.3, e: 90, f: 30 });
  });

  it('multiplies nested ancestors from the outside in', () => {
    const matrix = measure(
      { rect: { left: 0, top: 0, width: 400, height: 220 } },
      {
        wrap: surface => (
          <div style={{ transform: 'matrix(2, 0, 0, 1, 0, 0)' }}>
            <div style={{ transform: ROTATED }}>{surface}</div>
          </div>
        ),
      }
    );
    expectMatrix(matrix, { a: 1.2, b: 0.8, c: -1.6, d: 0.6, e: 160, f: 0 });
  });

  it('applies the rotate property before the scale property', () => {
    const matrix = measure(
      { rect: { left: 0, top: 0, width: 300, height: 400 } },
      { wrap: inside({ rotate: '90deg', scale: '2 3' }) }
    );
    expectMatrix(matrix, { a: 0, b: 2, c: -3, d: 0, e: 300, f: 0 });
  });

  it('includes the transform of the surface itself', () => {
    const matrix = measure(
      { rect: { left: 50, top: 30, width: 200, height: 220 } },
      { style: { transform: ROTATED } }
    );
    expectMatrix(matrix, { a: 0.6, b: 0.8, c: -0.8, d: 0.6, e: 130, f: 30 });
  });

  it('measures an svg element, which has no offset size', () => {
    const { container } = render(
      <div style={{ transform: ROTATED }}>
        <svg />
      </div>
    );
    const svg = container.querySelector('svg') as SVGSVGElement;
    svg.getBoundingClientRect = () => ({ left: 50, top: 30, width: 200, height: 220 }) as DOMRect;
    Object.defineProperty(svg, 'clientWidth', { value: 200 });
    Object.defineProperty(svg, 'clientHeight', { value: 100 });
    const matrix = measureSurface(svg as Element as HTMLElement, undefined);
    expectMatrix(matrix, { a: 0.6, b: 0.8, c: -0.8, d: 0.6, e: 130, f: 30 });
  });

  it('crosses a shadow root through its host', () => {
    const host = document.createElement('div');
    host.style.transform = ROTATED;
    document.body.append(host);
    const shadow = host.attachShadow({ mode: 'open' });
    const matrix = measure(
      { rect: { left: 50, top: 30, width: 200, height: 220 } },
      { wrap: surface => createPortal(surface, shadow) }
    );
    host.remove();
    expectMatrix(matrix, { a: 0.6, b: 0.8, c: -0.8, d: 0.6, e: 130, f: 30 });
  });

  it.each([
    ['without transforms', 'none'],
    ['under a rotated ancestor', ROTATED],
    ['under a collapsed ancestor', 'matrix(0, 0, 0, 0, 0, 0)'],
  ])('stays finite and invertible for a zero-size element %s', (_, transform) => {
    const matrix = measure(
      { rect: { left: 5, top: 6, width: 0, height: 0 }, size: { width: 0, height: 0 } },
      { wrap: inside({ transform }) }
    );
    expect(Object.values(invert(matrix)).every(Number.isFinite)).toBe(true);
    expect(matrix).toMatchObject({ e: 5, f: 6 });
  });

  it('stays invertible when an ancestor collapses a sized element', () => {
    const matrix = measure(
      { rect: { left: 5, top: 6, width: 0, height: 0 } },
      { wrap: inside({ transform: 'matrix(0, 0, 0, 0, 0, 0)' }) }
    );
    expect(Object.values(invert(matrix)).every(Number.isFinite)).toBe(true);
  });
});

describe('Surface invalidation', () => {
  let stop: () => void;
  afterEach(() => stop());

  function subscribed(props: SurfaceProps = {}) {
    const ref = createRef<SurfaceHandle>();
    const tree = (next: SurfaceProps) => (
      <div data-testid="scroller">
        <Surface ref={ref} {...next} />
        <div data-testid="sibling" />
      </div>
    );
    const { rerender } = render(tree(props));
    const listener = vi.fn();
    const unsubscribe = ref.current!.subscribe(listener);
    stop = unsubscribe;
    return { ref, listener, unsubscribe, update: (next: SurfaceProps) => rerender(tree(next)) };
  }

  it('notifies subscribers when invalidated by hand', () => {
    const { ref, listener } = subscribed();
    ref.current!.invalidate();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('notifies when the surface or one of its ancestors scrolls', () => {
    const { ref, listener } = subscribed();
    fireEvent.scroll(ref.current!.element()!);
    fireEvent.scroll(screen.getByTestId('scroller'));
    fireEvent.scroll(document);
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('ignores the scroll of unrelated elements', () => {
    const { listener } = subscribed();
    fireEvent.scroll(screen.getByTestId('sibling'));
    expect(listener).not.toHaveBeenCalled();
  });

  it('notifies when zoom or pan change, with the new matrix already available', () => {
    const { ref, listener, update } = subscribed({ viewport: { zoom: 1 } });
    listener.mockImplementation(() => expect(ref.current!.getMatrix().a).toBe(2));
    update({ viewport: { zoom: 1 } });
    expect(listener).not.toHaveBeenCalled();
    update({ viewport: { zoom: 2 } });
    update({ viewport: { zoom: 2, pan: { x: 5, y: 0 } } });
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('stops notifying after unsubscribing', () => {
    const { ref, listener, unsubscribe } = subscribed();
    unsubscribe();
    ref.current!.invalidate();
    fireEvent.scroll(document);
    fireEvent(window, new Event('resize'));
    expect(listener).not.toHaveBeenCalled();
  });
});

it('keeps autoScroll off the element and tells the handle about it', () => {
  const surface = createRef<SurfaceHandle>();
  const { container, rerender } = render(<Surface ref={surface} />);
  expect(surface.current?.autoScrolls?.()).toBe(true);
  rerender(<Surface ref={surface} autoScroll={false} />);
  expect(surface.current?.autoScrolls?.()).toBe(false);
  expect(container.firstElementChild?.getAttributeNames()).toEqual(['style']);
});
