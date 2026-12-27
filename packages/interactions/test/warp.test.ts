import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Corner, Warp } from 'frameable-core';
import { createSurface, createWarpController, describeWarp } from '../src';
import type { WarpOptions, WarpTransaction } from '../src';
import { elementWith, nextFrame, pointer, start } from './helpers';

function setup(overrides: Partial<WarpOptions> = {}, zoom = 1) {
  let warp: Warp | undefined;
  let transaction: WarpTransaction | null = null;
  const onChange = vi.fn<(next: Warp) => void>(next => {
    warp = next;
  });
  const onTransaction = vi.fn<(transaction: WarpTransaction) => void>();
  const surface = createSurface({
    element: () => document.createElement('div'),
    viewport: () => ({ zoom }),
  });
  const controller = createWarpController({
    options: () => ({ frame: start, warp, onChange, onTransaction, ...overrides }),
    surface: () => surface,
    setState: next => {
      transaction = next;
    },
  });
  const handle = (corner: Corner) => {
    const element = elementWith({
      pointerdown: event => controller.pointerDown(corner, event),
    });
    element.addEventListener('keydown', event => controller.keyDown(corner, event));
    document.body.append(element);
    return element;
  };
  return {
    controller,
    handle,
    onChange,
    onTransaction,
    phases: () => onTransaction.mock.calls.map(([{ phase }]) => phase),
    transaction: () => transaction,
    warp: () => warp,
  };
}

const press = (target: EventTarget, key: string, init: KeyboardEventInit = {}) =>
  target.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  );

describe('createWarpController', () => {
  afterEach(() => document.body.replaceChildren());

  it('moves a corner with the pointer under zoom', async () => {
    const { handle, warp, transaction, phases } = setup({}, 2);
    const corner = handle('ne');
    pointer(corner, 'down', 0, 0);
    expect(transaction()).toBeNull();
    pointer(corner, 'move', 20, 10);
    expect(transaction()).toMatchObject({ kind: 'warp', phase: 'start', corner: 'ne' });
    await nextFrame();
    expect(warp()).toEqual({ ne: { x: 0.1, y: 0.1 } });
    pointer(corner, 'up', 40, 10);
    expect(warp()).toEqual({ ne: { x: 0.2, y: 0.1 } });
    expect(transaction()).toBeNull();
    expect(phases()).toEqual(['start', 'update', 'end']);
  });

  it('restores the initial warp on Escape and on cancel', async () => {
    const { controller, handle, warp, phases } = setup();
    const corner = handle('nw');
    pointer(corner, 'down', 0, 0);
    pointer(corner, 'up', 10, 0);
    const before = warp();
    pointer(corner, 'down', 0, 0);
    pointer(corner, 'move', 30, 20);
    await nextFrame();
    expect(warp()).not.toEqual(before);
    press(window, 'Escape');
    expect(warp()).toEqual(before);
    pointer(corner, 'down', 0, 0);
    pointer(corner, 'move', 30, 20);
    controller.cancel();
    expect(warp()).toEqual(before);
    expect(phases().filter(phase => phase === 'cancel')).toHaveLength(2);
  });

  it('changes nothing on a press without movement', () => {
    const { handle, onChange, phases } = setup();
    const corner = handle('nw');
    pointer(corner, 'down', 0, 0);
    pointer(corner, 'up', 1, 0);
    expect(onChange).not.toHaveBeenCalled();
    expect(phases()).toEqual([]);
  });

  it('moves a corner with the arrow keys, each press on its own', () => {
    const { handle, warp, phases } = setup();
    const corner = handle('sw');
    press(corner, 'ArrowRight');
    expect(warp()).toEqual({ sw: { x: 0.01, y: 0 } });
    press(corner, 'ArrowUp', { shiftKey: true });
    expect(warp()?.sw?.y).toBeCloseTo(-0.2);
    press(corner, 'a');
    expect(phases()).toEqual(['start', 'update', 'end', 'start', 'update', 'end']);
  });

  it('ignores other pointers, other buttons and everything while disabled', () => {
    const { handle, transaction, phases } = setup();
    const corner = handle('nw');
    pointer(corner, 'down', 0, 0, { button: 2 });
    expect(transaction()).toBeNull();
    pointer(corner, 'down', 0, 0);
    pointer(corner, 'move', 9, 0);
    pointer(corner, 'up', 50, 50, { pointerId: 9 });
    expect(phases()).toEqual(['start']);

    const disabled = setup({ disabled: true });
    const idle = disabled.handle('nw');
    pointer(idle, 'down', 0, 0);
    press(idle, 'ArrowRight');
    expect(disabled.phases()).toEqual([]);
  });
});

it('moves a corner by the steps that the app sets', () => {
  const { handle, warp } = setup({ keyboardSteps: { distance: 5, largeDistance: 20 } });
  press(handle('nw'), 'ArrowRight');
  expect(warp()?.nw?.x).toBeCloseTo(0.05);
  press(handle('nw'), 'ArrowRight', { shiftKey: true });
  expect(warp()?.nw?.x).toBeCloseTo(0.25);
});

describe('a change from code', () => {
  it('is one transaction without a corner, which the announcer leaves to the app', () => {
    const { controller, warp, onTransaction, phases } = setup();
    const next = { se: { x: 0.2, y: 0 } };
    controller.transform(next);
    expect(warp()).toEqual(next);
    expect(phases()).toEqual(['start', 'update', 'end']);
    const [end] = onTransaction.mock.lastCall ?? [];
    expect(end).toMatchObject({ source: 'programmatic', initial: {}, warp: next });
    expect(end).not.toHaveProperty('corner');
    expect(end && describeWarp(end)).toBeNull();
    controller.transform({ se: { x: 0.2, y: 0 }, nw: { x: 0, y: 0 } });
    controller.transform({});
    expect(phases()).toHaveLength(3);
    controller.reset();
    expect(warp()).toEqual({});
    expect(phases()).toHaveLength(6);
    expect(onTransaction.mock.lastCall?.[0]).toMatchObject({ initial: next, warp: {} });
    controller.reset();
    expect(phases()).toHaveLength(6);
  });

  it('changes only the corners that it gets', () => {
    const { controller, warp } = setup();
    controller.transform({ nw: { x: 0.1, y: 0 }, se: { x: 0.2, y: 0 } });
    controller.transform({ ne: { x: 0.3, y: 0 } });
    expect(warp()).toEqual({
      nw: { x: 0.1, y: 0 },
      ne: { x: 0.3, y: 0 },
      se: { x: 0.2, y: 0 },
    });
    controller.transform({
      se: { x: 0, y: 0 },
      nw: { x: NaN, y: 0 },
      ne: { x: 0, y: Infinity },
      sw: undefined,
    } as unknown as Warp);
    expect(warp()).toEqual({
      nw: { x: 0.1, y: 0 },
      ne: { x: 0.3, y: 0 },
      se: { x: 0, y: 0 },
    });
  });

  it('waits for the end of a drag and does nothing while it is disabled', () => {
    const { controller, handle, onChange } = setup();
    pointer(handle('nw'), 'down', 0, 0);
    controller.transform({ se: { x: 0.2, y: 0 } });
    expect(onChange).not.toHaveBeenCalled();
    controller.cancel();
    const disabled = setup({ disabled: true, warp: { se: { x: 0.2, y: 0 } } });
    disabled.controller.transform({ se: { x: 0.4, y: 0 } });
    disabled.controller.reset();
    expect(disabled.onChange).not.toHaveBeenCalled();
  });
});
