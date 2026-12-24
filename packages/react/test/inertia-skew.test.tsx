import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode, useState } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Transformer, corners, toStyle, useFrame, useGroup } from '../src';
import type {
  Frame,
  GroupUpdate,
  Point,
  Transaction,
  TransformerProps,
  UseFrameOptions,
} from '../src';

const start: Frame = { x: 10, y: 20, width: 100, height: 50, rotation: 0 };

type BoxOptions = Omit<UseFrameOptions, 'frame' | 'onChange'>;

function Box({ expose, ...options }: BoxOptions & { expose: (frame: Frame) => void }) {
  const [frame, setFrame] = useState(start);
  const box = useFrame({ ...options, frame, onChange: setFrame });
  expose(frame);
  return (
    <div data-testid="box" {...box.getDragProps()} style={toStyle(frame)}>
      <span data-testid="skew-n" {...box.getSkewProps('n')} />
      <span data-testid="skew-e" {...box.getSkewProps('e')} />
    </div>
  );
}

function setup(options: BoxOptions = {}) {
  let frame = start;
  const onTransaction = vi.fn<(transaction: Transaction) => void>();
  const element = (next: BoxOptions) => (
    <StrictMode>
      <Box
        onTransaction={onTransaction}
        {...options}
        {...next}
        expose={exposed => (frame = exposed)}
      />
    </StrictMode>
  );
  const view = render(element({}));
  return {
    ...view,
    change: (next: BoxOptions) => view.rerender(element(next)),
    frame: () => frame,
    onTransaction,
    phases: () => onTransaction.mock.calls.map(([{ phase }]) => phase),
  };
}

const pointer = (clientX: number, clientY: number, extra: object = {}) => ({
  pointerId: 1,
  button: 0,
  clientX,
  clientY,
  ...extra,
});

const advance = (milliseconds: number) => act(() => vi.advanceTimersByTime(milliseconds));

function fling(target: Element) {
  fireEvent.pointerDown(target, pointer(0, 0));
  advance(50);
  fireEvent.pointerMove(target, pointer(25, 0));
  advance(50);
  fireEvent.pointerUp(target, pointer(50, 0));
}

beforeAll(() => {
  HTMLElement.prototype.setPointerCapture = vi.fn();
  HTMLElement.prototype.releasePointerCapture = vi.fn();
});

describe('inertia', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('glides after the release as one transaction', () => {
    const { frame, phases } = setup({ inertia: true });
    fling(screen.getByTestId('box'));
    expect(frame().x).toBe(35);
    advance(100);
    expect(frame().x).toBeGreaterThan(60);
    advance(5000);
    expect(frame().x).toBeCloseTo(160);
    expect(phases().filter(phase => phase !== 'update')).toEqual(['start', 'end']);
  });

  it('keeps the frame where it is when the hook unmounts or gets disabled', () => {
    const unmounted = setup({ inertia: true });
    fling(screen.getByTestId('box'));
    advance(100);
    const { x } = unmounted.frame();
    unmounted.unmount();
    expect(unmounted.phases().at(-1)).toBe('end');
    expect(unmounted.onTransaction.mock.lastCall?.[0].frame.x).toBeCloseTo(x);

    const disabled = setup({ inertia: true });
    fling(screen.getByTestId('box'));
    advance(100);
    disabled.change({ disabled: true });
    expect(disabled.phases().at(-1)).toBe('end');
    expect(disabled.frame().x).toBeGreaterThan(60);
    const rested = disabled.frame().x;
    advance(5000);
    expect(disabled.frame().x).toBe(rested);
  });

  it('works through the Transformer', () => {
    const onChange = vi.fn<(frame: Frame) => void>();
    function App() {
      const [frame, setFrame] = useState(start);
      return (
        <Transformer
          frame={frame}
          onChange={next => {
            setFrame(next);
            onChange(next);
          }}
          inertia={{ timeConstant: 100 }}
        />
      );
    }
    const { container } = render(<App />);
    fling(container.querySelector('.frameable-transformer') as Element);
    advance(5000);
    expect(onChange.mock.lastCall?.[0].x).toBeCloseTo(110);
  });
});

describe('skew', () => {
  it('slants the frame from an edge and renders it', () => {
    const { frame, onTransaction } = setup();
    const handle = screen.getByTestId('skew-n');
    expect(handle.dataset).toMatchObject({ frameable: 'skew', frameableHandle: 'n' });
    fireEvent.pointerDown(handle, pointer(60, 20));
    fireEvent.pointerUp(handle, pointer(110, 20));
    expect(frame().skewX).toBeCloseTo(-45);
    expect(screen.getByTestId('box').style.transform).toContain('skew(-45deg');
    expect(onTransaction.mock.lastCall?.[0]).toMatchObject({ kind: 'skew', handle: 'n' });
  });

  it('reads Shift for steps and Alt for the center', () => {
    const { frame } = setup();
    const handle = screen.getByTestId('skew-e');
    fireEvent.pointerDown(handle, pointer(110, 45));
    fireEvent.pointerUp(handle, pointer(110, 73, { shiftKey: true, altKey: true }));
    expect(frame().skewY).toBeCloseTo(30);
    expect(frame().y).toBeCloseTo(start.y);
  });

  it('is off with the operations constraint', () => {
    const { frame, phases } = setup({ constraints: { operations: ['resize'] } });
    const handle = screen.getByTestId('skew-n');
    fireEvent.pointerDown(handle, pointer(60, 20));
    fireEvent.pointerUp(handle, pointer(110, 20));
    expect(frame()).toEqual(start);
    expect(phases()).toEqual([]);
  });

  it('adds skew handles to the Transformer on request', () => {
    const props = { frame: start, onChange: () => undefined };
    const skewHandles = (extra: Partial<TransformerProps> = {}) => {
      const { container, unmount } = render(
        <Transformer {...({ ...props, ...extra } as TransformerProps)} />
      );
      const names = [...container.querySelectorAll<HTMLElement>('.frameable-skew')].map(
        ({ dataset }) => dataset['frameableHandle']
      );
      unmount();
      return names;
    };
    expect(skewHandles()).toEqual([]);
    expect(skewHandles({ skew: true })).toEqual(['n', 'e', 's', 'w']);
    expect(skewHandles({ skew: true, constraints: { operations: ['resize'] } })).toEqual([]);
  });

  it('keeps a skewed member attached to its group', () => {
    const before: Frame = { ...start, skewX: 20 };
    const onUpdate = vi.fn<(updates: GroupUpdate[]) => void>();
    function App() {
      const [items, setItems] = useState([
        { id: 'a', frame: before },
        { id: 'b', frame: { ...start, x: 200 } },
      ]);
      const group = useGroup({
        items,
        getFrame: item => item.frame,
        onChange: updates => {
          onUpdate(updates);
          setItems(updates);
        },
      });
      return <span data-testid="edge" {...group.getHandleProps('e')} />;
    }
    render(<App />);
    const edge = screen.getByTestId('edge');
    fireEvent.pointerDown(edge, pointer(300, 45));
    fireEvent.pointerUp(edge, pointer(600, 45));
    const left = Math.min(...corners(before).map(({ x }) => x));
    const scale = (300 - left + 300) / (300 - left);
    const scaled = ({ x, y }: Point) => ({ x: left + (x - left) * scale, y });
    const [member] = onUpdate.mock.lastCall?.[0] ?? [];
    expect(member?.id).toBe('a');
    corners(member?.frame ?? before).forEach((corner, index) => {
      const expected = scaled(corners(before)[index] ?? corner);
      expect(corner.x).toBeCloseTo(expected.x);
      expect(corner.y).toBeCloseTo(expected.y);
    });
  });
});
