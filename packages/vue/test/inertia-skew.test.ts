import { defineComponent, h, nextTick, reactive, ref } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Transformer, toStyle, toWarpedStyle, useFrame } from '../src';
import type { Frame, Transaction, TransformerProps, UseFrameOptions } from '../src';
import {
  attach,
  find,
  key,
  mockPointerCapture,
  nextFrame,
  phasesOf,
  pointer,
  start,
} from './helpers';

function setup(
  options: Omit<UseFrameOptions, 'frame' | 'onChange' | 'onTransaction'> = {},
  mutable?: Frame
) {
  const frame = ref<Frame>(mutable ?? start);
  const onTransaction = vi.fn<(transaction: Transaction) => void>();
  const wrapper = attach(
    defineComponent(() => {
      const box = useFrame({
        ...options,
        frame,
        onTransaction,
        onChange: next => {
          if (mutable) Object.assign(mutable, next);
          else frame.value = next;
        },
      });
      return () =>
        h('div', { 'data-testid': 'box', ...box.getDragProps(), style: toStyle(frame.value) }, [
          h('span', { 'data-testid': 'skew', ...box.getSkewProps('n') }),
        ]);
    })
  );
  return { wrapper, frame, onTransaction, element: (id: string) => find(wrapper, id) };
}

function fling(target: Element) {
  pointer(target, 'down', 0, 0);
  vi.advanceTimersByTime(50);
  pointer(target, 'move', 25, 0);
  vi.advanceTimersByTime(50);
  pointer(target, 'up', 50, 0);
}

function renderTransformer(props: TransformerProps) {
  const frame = ref<Frame>(start);
  const wrapper = attach(
    defineComponent(
      () => () =>
        h(Transformer, {
          ...props,
          frame: frame.value,
          'onUpdate:frame': next => {
            frame.value = next;
          },
        })
    )
  );
  return { wrapper, frame };
}

beforeEach(() => {
  mockPointerCapture();
});

describe('inertia', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('glides after the release as one transaction, with a reactive option', () => {
    const inertia = ref(false);
    const { frame, element, onTransaction } = setup({ inertia });
    fling(element('box'));
    vi.advanceTimersByTime(5000);
    expect(frame.value.x).toBe(60);
    inertia.value = true;
    onTransaction.mockClear();
    fling(element('box'));
    vi.advanceTimersByTime(5000);
    expect(frame.value.x).toBeCloseTo(210);
    expect(phasesOf(onTransaction).filter(phase => phase !== 'update')).toEqual(['start', 'end']);
  });

  it('keeps the frame where it is when the component unmounts', () => {
    const { wrapper, frame, element, onTransaction } = setup({ inertia: true });
    fling(element('box'));
    vi.advanceTimersByTime(100);
    const { x } = frame.value;
    wrapper.unmount();
    vi.advanceTimersByTime(5000);
    expect(phasesOf(onTransaction).at(-1)).toBe('end');
    expect(x).toBeGreaterThan(60);
    expect(frame.value.x).toBe(x);
  });

  it('works through the Transformer', () => {
    const { wrapper, frame } = renderTransformer({ inertia: { timeConstant: 100 } });
    fling(wrapper.get('.frameable-transformer').element);
    vi.advanceTimersByTime(5000);
    expect(frame.value.x).toBeCloseTo(110);
  });
});

describe('skew', () => {
  it('slants the frame from an edge and renders it', async () => {
    const { frame, element, onTransaction } = setup();
    expect(element('skew').dataset).toMatchObject({ frameable: 'skew', frameableHandle: 'n' });
    pointer(element('skew'), 'down', 60, 10);
    pointer(element('skew'), 'up', 110, 10);
    await nextTick();
    expect(frame.value.skewX).toBeCloseTo(-45);
    expect(element('box').style.transform).toContain('skew(-45deg');
    expect(onTransaction.mock.lastCall?.[0].kind).toBe('skew');
  });

  it('restores a frame that is mutated in place when a skew is cancelled', async () => {
    const frame = reactive<Frame>({ ...start });
    const { element } = setup({}, frame);
    pointer(element('skew'), 'down', 60, 10);
    pointer(element('skew'), 'move', 110, 10);
    await nextFrame();
    expect(frame.skewX).toBeCloseTo(-45);
    key(window, 'Escape');
    expect(frame).toEqual({ ...start, skewX: 0, skewY: 0 });
  });

  it('adds skew handles to the Transformer on request', () => {
    const names = (props: TransformerProps) =>
      renderTransformer(props)
        .wrapper.findAll<HTMLElement>('.frameable-skew')
        .map(({ element }) => element.dataset['frameableHandle']);
    expect(names({})).toEqual([]);
    expect(names({ skew: true })).toEqual(['n', 'e', 's', 'w']);
    expect(names({ skew: true, constraints: { operations: ['resize'] } })).toEqual([]);
  });
});

it('renders a warped frame in pixels', () => {
  const style = toWarpedStyle(start, { ne: { x: 0.1, y: 0 } });
  expect(style).toMatchObject({ left: '10px', width: '100px' });
  expect(style.transform).toContain('matrix3d(');
  expect(toWarpedStyle(start)).toEqual(toStyle(start));
});
