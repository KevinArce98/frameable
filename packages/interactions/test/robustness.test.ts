import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnyTransaction, Frame, SortableList, Transaction, Warp } from 'frameable-core';
import {
  createDrawController,
  createFrameController,
  createPinchController,
  createSelectionController,
  createSortableController,
  createSurface,
  createViewportController,
  createWarpController,
} from '../src';
import type { FrameOptions, PinchOptions, PointerInput } from '../src';
import { elementWith, key, nextFrame, phasesOf, pointer, start, transactionSpy } from './helpers';

const surface = createSurface({ element: () => null, viewport: () => undefined });
const HELD = { buttons: 1 };
const finger = (pointerId: number) => ({
  pointerId,
  pointerType: 'touch',
  isPrimary: pointerId === 1,
  buttons: 1,
});

beforeEach(() => {
  document.body.replaceChildren();
});

afterEach(() => {
  vi.useRealTimers();
});

function placeFrame(overrides: Partial<FrameOptions> = {}) {
  let frame: Frame = start;
  const onTransaction = transactionSpy();
  const setFrame = (next: Frame) => {
    frame = next;
  };
  const controller = createFrameController({
    options: () => ({ onTransaction, onChange: setFrame, ...overrides, frame }),
    surface: () => surface,
    setState: () => undefined,
  });
  const element = elementWith({
    pointerdown: event => controller.pointerDown('move', event),
    pointermove: controller.pointerMove,
    pointerup: controller.pointerUp,
    keydown: controller.keyDown,
  });
  element.tabIndex = 0;
  document.body.append(element);
  return { controller, element, onTransaction, setFrame, frame: () => frame };
}

describe('a value that changes between the press and the drag', () => {
  it('drags from what a field commits when the press takes its focus', () => {
    const { controller, element, frame } = placeFrame();
    const field = document.body.appendChild(document.createElement('input'));
    field.addEventListener('blur', () => controller.transform({ x: 200 }));
    field.focus();
    pointer(element, 'down', 0, 0, HELD);
    expect(frame().x).toBe(200);
    pointer(element, 'up', 10, 0);
    expect(frame().x).toBe(210);
  });

  it('takes a change from code until the pointer moves, and none after', () => {
    const { controller, element, frame, onTransaction } = placeFrame();
    pointer(element, 'down', 0, 0, HELD);
    controller.transform({ x: 50 });
    expect(frame().x).toBe(50);
    pointer(element, 'move', 10, 0, HELD);
    controller.transform({ x: 500 });
    pointer(element, 'up', 20, 0);
    expect(frame().x).toBe(70);
    expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'end', 'start', 'end']);
  });

  it('starts a marquee, a sort and a warp from the latest value', () => {
    const transactions: AnyTransaction[] = [];
    const onTransaction = (transaction: AnyTransaction) => transactions.push(transaction);
    let selected = ['a'];
    let warp: Warp = {};
    let lists: SortableList<{ id: string }>[] = [{ id: 'list', items: [{ id: 'a' }, { id: 'b' }] }];
    const host = { surface: () => surface, setState: () => undefined };
    const selection = createSelectionController<{ id: string }>({
      ...host,
      options: () => ({
        items: [],
        selected,
        getFrame: () => start,
        onTransaction,
        onChange: next => {
          selected = next;
        },
      }),
    });
    const corner = createWarpController({
      ...host,
      options: () => ({ frame: start, warp, onChange: () => undefined, onTransaction }),
    });
    const sort = createSortableController<{ id: string }>({
      ...host,
      options: () => ({ lists, getFrame: () => start, onChange: () => undefined, onTransaction }),
    });
    const elements = [
      elementWith({
        pointerdown: selection.pointerDown,
        pointermove: selection.pointerMove,
        pointerup: selection.pointerUp,
      }),
      elementWith({ pointerdown: event => corner.pointerDown('nw', event) }),
      elementWith({ pointerdown: event => sort.pointerDown({ id: 'b' }, event) }),
    ];
    document.body.append(...elements);
    const changes = [
      () => {
        selected = ['b'];
      },
      () => {
        warp = { nw: { x: 0.1, y: 0 } };
      },
      () => {
        lists = [{ id: 'list', items: [{ id: 'b' }, { id: 'a' }] }];
      },
    ];
    elements.forEach((element, index) => {
      pointer(element, 'down', 0, 0, HELD);
      changes[index]?.();
      pointer(element, 'move', 9, 0, HELD);
      key(window, 'Escape');
      pointer(element, 'up', 9, 0);
    });
    const starts = transactions.filter(({ phase }) => phase === 'start');
    expect(starts.map(({ initial }) => initial)).toEqual([
      ['b'],
      { nw: { x: 0.1, y: 0 } },
      [{ id: 'list', items: [{ id: 'b' }, { id: 'a' }] }],
    ]);
  });
});

describe('a listener that vetoes', () => {
  it('starts nothing after preventDefault, with the pointer or the keyboard', () => {
    const onChange = vi.fn();
    const controller = createFrameController({
      options: () => ({ frame: start, onChange }),
      surface: () => surface,
      setState: () => undefined,
    });
    const corner = createWarpController({
      options: () => ({ frame: start, onChange }),
      surface: () => surface,
      setState: () => undefined,
    });
    const elements = [
      elementWith({
        pointerdown: event => controller.pointerDown('move', event),
        pointermove: controller.pointerMove,
        pointerup: controller.pointerUp,
        keydown: controller.keyDown,
      }),
      elementWith({
        pointerdown: event => corner.pointerDown('nw', event),
        keydown: event => corner.keyDown('nw', event),
      }),
    ];
    for (const element of elements) {
      const veto = (event: Event) => event.preventDefault();
      element.addEventListener('pointerdown', veto, { capture: true });
      element.addEventListener('keydown', veto, { capture: true });
      document.body.append(element);
      pointer(element, 'down', 0, 0, HELD);
      pointer(element, 'up', 40, 0);
      key(element, 'ArrowRight');
    }
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('an onChange that fails or calls back', () => {
  it('still ends a drag when the last change throws', () => {
    const { controller, onTransaction } = placeFrame({
      onChange: () => {
        throw new Error('refused');
      },
    });
    const target = elementWith({});
    const press = (clientX: number, buttons: number): PointerInput => ({
      target,
      currentTarget: target,
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
      button: 0,
      buttons,
      clientX,
      clientY: 0,
      shiftKey: false,
      altKey: false,
      metaKey: false,
      ctrlKey: false,
      defaultPrevented: false,
      preventDefault: () => undefined,
      stopPropagation: () => undefined,
    });
    controller.pointerDown('move', press(0, 1));
    expect(() => controller.pointerUp(press(40, 0))).toThrow('refused');
    expect(phasesOf(onTransaction)).toEqual(['start', 'end']);
    expect(controller.isLive()).toBe(false);
  });

  it('ignores a change from code while the release is being written', () => {
    const calls: string[] = [];
    let controller: ReturnType<typeof createFrameController> | null = null;
    let frame: Frame = start;
    controller = createFrameController({
      options: () => ({
        frame,
        onChange: next => {
          frame = next;
          if (next.x > 50) controller?.transform({ x: 50 });
        },
        onTransaction: ({ phase, source }) => calls.push(`${phase} ${source}`),
      }),
      surface: () => surface,
      setState: () => undefined,
    });
    const element = document.body.appendChild(
      elementWith({
        pointerdown: event => controller.pointerDown('move', event),
        pointerup: controller.pointerUp,
      })
    );
    pointer(element, 'down', 0, 0, HELD);
    pointer(element, 'up', 80, 0);
    expect(calls).toEqual(['start pointer', 'end pointer']);
  });
});

describe('several fingers', () => {
  function placePinch(frame: Frame, options: Partial<PinchOptions> = {}) {
    let current = frame;
    const onTransaction = transactionSpy();
    const pinch = createPinchController({
      options: () => ({
        controllers: [],
        onTransaction,
        ...options,
        frame: current,
        onChange: next => {
          current = next;
        },
      }),
      surface: () => surface,
      setState: () => undefined,
    });
    const canvas = document.createElement('div');
    const listen = (type: string, listener: (event: PointerEvent) => void) =>
      canvas.addEventListener(type, event => listener(event as PointerEvent), true);
    listen('pointerdown', pinch.pointerDownCapture);
    listen('pointermove', pinch.pointerMoveCapture);
    listen('pointerup', pinch.pointerUpCapture);
    document.body.append(canvas);
    return { canvas, onTransaction, frame: () => current };
  }

  it('cancels the drag of a finger that the pinch leaves out', async () => {
    let isSelected = false;
    const { canvas } = placePinch(start, {
      get disabled() {
        return !isSelected;
      },
    });
    const { controller, element, onTransaction } = placeFrame();
    canvas.append(element);
    pointer(canvas, 'down', 300, 300, finger(1));
    pointer(element, 'down', 0, 0, finger(2));
    pointer(element, 'move', 30, 0, finger(2));
    await nextFrame();
    isSelected = true;
    pointer(canvas, 'down', 400, 300, finger(3));
    expect(controller.isLive()).toBe(false);
    expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'cancel']);
  });

  it('does not continue a named drag of another frame', () => {
    const other = { ...start, x: 500, width: 10 };
    const transaction = { frame: { ...other, x: 540 }, initial: other } as Transaction;
    const { canvas, frame } = placePinch(start, {
      controllers: [{ cancel: () => undefined, transaction }],
    });
    pointer(canvas, 'down', 0, 0, finger(1));
    pointer(canvas, 'down', 100, 0, finger(2));
    pointer(canvas, 'move', 150, 0, finger(2));
    key(window, 'Escape');
    expect(frame()).toEqual(start);
  });
});

it('ends a glide when a press pans the canvas instead', () => {
  vi.useFakeTimers();
  const { controller, element } = placeFrame({ inertia: true });
  const viewport = createViewportController({
    options: () => ({ viewport: { zoom: 1, pan: { x: 0, y: 0 } }, onChange: () => undefined }),
    surface: () => ({ ...surface, element: () => document.body }),
    setState: () => undefined,
  });
  viewport.connect();
  pointer(element, 'down', 0, 0, HELD);
  for (const x of [20, 40, 60, 80]) {
    vi.advanceTimersByTime(20);
    pointer(element, 'move', x, 0, HELD);
  }
  vi.advanceTimersByTime(20);
  pointer(element, 'up', 100, 0);
  expect(controller.isLive()).toBe(true);
  pointer(document.body, 'down', 400, 400, { button: 1, buttons: 4 });
  expect(controller.isLive()).toBe(false);
  viewport.disconnect();
});

it('lets the app open a file picker when a drawing ends, and stops the click of the drawing', () => {
  const picker = document.body.appendChild(document.createElement('input'));
  const opened = vi.fn();
  picker.addEventListener('click', opened);
  const draw = createDrawController({
    options: () => ({ onDraw: () => picker.click() }),
    surface: () => surface,
    setState: () => undefined,
  });
  const canvas = document.body.appendChild(
    elementWith({
      pointerdown: draw.pointerDownCapture,
      pointermove: draw.pointerMove,
      pointerup: draw.pointerUp,
    })
  );
  const onClick = vi.fn();
  canvas.addEventListener('click', onClick);
  pointer(canvas, 'down', 0, 0, HELD);
  pointer(canvas, 'move', 50, 50, HELD);
  pointer(canvas, 'up', 60, 60);
  canvas.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
  expect(opened).toHaveBeenCalledOnce();
  expect(onClick).not.toHaveBeenCalled();
});

it('selects everything right after clearing it', async () => {
  let selected = ['a', 'b'];
  let rendered = selected;
  const controller = createSelectionController<{ id: string }>({
    options: () => ({
      items: [{ id: 'a' }, { id: 'b' }],
      selected: rendered,
      getFrame: () => start,
      onChange: next => {
        selected = next;
      },
    }),
    surface: () => surface,
    setState: () => undefined,
  });
  controller.clear();
  controller.selectAll();
  rendered = selected;
  await Promise.resolve();
  expect(selected).toEqual(['a', 'b']);
});
