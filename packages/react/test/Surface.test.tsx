import { fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Surface } from '../src';
import type { Matrix, SurfaceHandle, SurfaceProps } from '../src';

const ROTATED = 'matrix(0.6, 0.8, -0.8, 0.6, 0, 0)';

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

describe('the matrix of a Surface', () => {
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
