import { defineComponent, h, reactive, ref } from 'vue';
import { describe, expect, it, vi } from 'vitest';
import { createSurface } from 'frameable-interactions';
import { CORNERS, useWarp } from '../src';
import type { Frame, UseWarpOptions, UseWarpResult, Warp, WarpTransaction } from '../src';
import { attach, find, key, phasesOf, pointer, start } from './helpers';

function setup(options: Partial<UseWarpOptions> = {}) {
  const frame = ref<Frame>(start);
  const warp = ref<Warp>();
  const onTransaction = vi.fn<(transaction: WarpTransaction) => void>();
  const surface = createSurface({
    element: () => document.createElement('div'),
    viewport: () => ({ zoom: 2 }),
  });
  const result = {} as UseWarpResult;
  const wrapper = attach(
    defineComponent(() => {
      Object.assign(
        result,
        useWarp({
          frame,
          warp,
          surface,
          onTransaction,
          onChange: next => {
            warp.value = next;
          },
          ...options,
        })
      );
      return () =>
        CORNERS.map(corner =>
          h('span', { 'data-testid': corner, ...result.getCornerProps(corner) })
        );
    })
  );
  return { wrapper, frame, warp, result, onTransaction, corner: (id: string) => find(wrapper, id) };
}

describe('useWarp', () => {
  it('moves a corner under zoom and follows the frame', () => {
    const { corner, frame, warp, result } = setup();
    pointer(corner('se'), 'down', 0, 0);
    pointer(corner('se'), 'move', 9, 0);
    expect(result.isActive.value).toBe(true);
    expect(result.transaction.value).toMatchObject({ phase: 'start', corner: 'se' });
    pointer(corner('se'), 'up', 40, 20);
    expect(warp.value).toEqual({ se: { x: 0.2, y: 0.2 } });
    expect(result.isActive.value).toBe(false);
    expect(result.corners.value[2]).toEqual({ x: 130, y: 70 });
    frame.value = { ...start, x: 110 };
    expect(result.corners.value[2]).toEqual({ x: 230, y: 70 });
  });

  it('moves a named corner with the arrow keys', () => {
    const { corner, warp, onTransaction } = setup();
    expect(corner('nw').getAttribute('aria-label')).toBe('Top left corner');
    key(corner('nw'), 'ArrowRight');
    expect(warp.value?.nw?.x).toBeCloseTo(0.01);
    expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'end']);
  });

  it('keeps the initial warp apart from a reactive one', () => {
    const state = reactive<{ warp: Warp }>({ warp: { nw: { x: 0.1, y: 0 } } });
    const { corner, onTransaction } = setup({
      warp: () => state.warp,
      onChange: next => {
        Object.assign(state.warp, next);
      },
    });
    pointer(corner('ne'), 'down', 0, 0);
    pointer(corner('ne'), 'up', 40, 0);
    expect(state.warp.ne).toEqual({ x: 0.2, y: 0 });
    expect(onTransaction.mock.lastCall?.[0].initial).toEqual({ nw: { x: 0.1, y: 0 } });
  });

  it('cancels on unmount', () => {
    const { corner, onTransaction, wrapper } = setup();
    pointer(corner('ne'), 'down', 0, 0);
    pointer(corner('ne'), 'move', 9, 0);
    wrapper.unmount();
    expect(phasesOf(onTransaction)).toEqual(['start', 'cancel']);
  });
});

it('reads reactive keyboard steps', () => {
  const keyboardSteps = ref({ distance: 10 });
  const { corner, warp } = setup({ keyboardSteps });
  key(corner('nw'), 'ArrowRight');
  expect(warp.value?.nw?.x).toBeCloseTo(0.1);
  keyboardSteps.value = { distance: 20 };
  key(corner('nw'), 'ArrowRight');
  expect(warp.value?.nw?.x).toBeCloseTo(0.3);
});

it('changes the shape from code in one transaction', () => {
  const { result, warp, onTransaction } = setup();
  result.transform({ se: { x: 0.5, y: 0 } });
  expect(warp.value).toEqual({ se: { x: 0.5, y: 0 } });
  expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'end']);
  result.reset();
  expect(warp.value).toEqual({});
});
