import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aabb, corners, snapToFrames, snapToLines } from 'frameable-core';
import type { AnyTransaction, Frame, SortableList, Transaction, Warp } from 'frameable-core';
import {
  announceSurface,
  createDrawController,
  createFrameController,
  createPinchController,
  createSelectionController,
  createSortableController,
  createSurface,
  createViewportController,
  createWarpController,
  screenSurface,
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

describe('an app that has not rendered the last change yet', () => {
  it('still starts a drag from it', () => {
    let latest: Frame = start;
    const onTransaction = transactionSpy();
    const controller = createFrameController({
      options: () => ({
        frame: start,
        onTransaction,
        onChange: next => {
          latest = next;
        },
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
    controller.transform({ x: 200 });
    pointer(element, 'up', 10, 0);
    expect(latest.x).toBe(210);
    expect(onTransaction.mock.lastCall?.[0]).toMatchObject({ initial: { x: 200 } });
  });

  it('still adds a marquee to it', () => {
    const rendered: string[] = [];
    let latest = rendered;
    const items = [{ id: 'far', x: 500 }];
    const selection = createSelectionController({
      options: () => ({
        items,
        selected: rendered,
        getFrame: ({ x }) => ({ ...start, x }),
        onChange: next => {
          latest = next;
        },
      }),
      surface: () => surface,
      setState: () => undefined,
    });
    const canvas = document.body.appendChild(
      elementWith({ pointerdown: selection.pointerDown, pointerup: selection.pointerUp })
    );
    const shift = { shiftKey: true };
    pointer(canvas, 'down', 0, 0, { ...HELD, ...shift });
    selection.selectAll();
    items.push({ id: 'near', x: 10 });
    pointer(canvas, 'up', 20, 20, shift);
    expect(latest).toEqual(['far', 'near']);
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
    const { element, onTransaction } = placeFrame();
    canvas.append(element);
    pointer(canvas, 'down', 300, 300, finger(1));
    pointer(element, 'down', 0, 0, finger(2));
    pointer(element, 'move', 30, 0, finger(2));
    await nextFrame();
    isSelected = true;
    pointer(canvas, 'down', 400, 300, finger(3));
    expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'cancel']);
  });

  it('goes back past the drag that it interrupted, also when nobody named it', async () => {
    let frame: Frame = start;
    const host = { surface: () => surface, setState: () => undefined };
    const options = () => ({
      frame,
      controllers: [],
      onChange: (next: Frame) => {
        frame = next;
      },
    });
    const controller = createFrameController({ ...host, options });
    const pinch = createPinchController({ ...host, options });
    const element = elementWith({
      pointerdown: event => controller.pointerDown('move', event),
      pointermove: controller.pointerMove,
    });
    const canvas = document.body.appendChild(document.createElement('div'));
    canvas.addEventListener('pointerdown', event => pinch.pointerDownCapture(event), true);
    canvas.append(element);
    pointer(element, 'down', 0, 0, finger(1));
    pointer(element, 'move', 30, 0, finger(1));
    await nextFrame();
    pointer(element, 'down', 100, 0, finger(2));
    expect(frame.x).toBe(start.x + 30);
    key(window, 'Escape');
    expect(frame).toEqual(start);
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
  const { element, onTransaction } = placeFrame({ inertia: true });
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
  expect(phasesOf(onTransaction)).not.toContain('end');
  pointer(document.body, 'down', 400, 400, { button: 1, buttons: 4 });
  expect(phasesOf(onTransaction).at(-1)).toBe('end');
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

describe('keys', () => {
  it('leave a frame alone while the pointer has it', () => {
    const { element, frame, onTransaction } = placeFrame();
    pointer(element, 'down', 0, 0, HELD);
    key(element, 'ArrowRight');
    key(element, 'Enter');
    expect(onTransaction).not.toHaveBeenCalled();
    pointer(element, 'move', 20, 0, HELD);
    key(element, 'ArrowRight');
    pointer(element, 'up', 20, 0);
    expect(phasesOf(onTransaction)).toEqual(['start', 'end']);
    expect(frame().x).toBe(start.x + 20);
  });

  it('end what they were changing when the pointer takes the frame', () => {
    const { element, frame, onTransaction } = placeFrame();
    key(element, 'Enter');
    key(element, 'ArrowRight');
    pointer(element, 'down', 0, 0, HELD);
    expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'end']);
    pointer(element, 'up', 20, 0);
    expect(phasesOf(onTransaction).slice(3)).toEqual(['start', 'end']);
    expect(frame().x).toBe(start.x + 21);
  });

  const focused = (overrides: Partial<FrameOptions> = {}) => {
    const state = { frame: start };
    const controller = createFrameController({
      options: () => ({
        ...overrides,
        frame: state.frame,
        onChange: next => {
          state.frame = next;
        },
      }),
      surface: () => screenSurface,
      setState: () => undefined,
    });
    const element = elementWith({
      keydown: controller.keyDown,
      pointerdown: event => controller.pointerDown('move', event),
      pointermove: controller.pointerMove,
    });
    document.body.append(element);
    return { state, controller, element };
  };

  it('leaves the arrows that it does not use to the page', () => {
    const { state, element } = focused({ constraints: { operations: ['rotate'] } });
    expect(key(element, 'ArrowRight').defaultPrevented).toBe(false);
    expect(state.frame).toBe(start);
    const { element: movable } = focused();
    expect(key(movable, 'ArrowRight', { metaKey: true }).defaultPrevented).toBe(false);
    expect(key(movable, 'ArrowRight').defaultPrevented).toBe(true);
  });

  it('rotates with the bracket keys of any layout, but not with AltGr', () => {
    const { state, element } = focused();
    key(element, 'х', { code: 'BracketLeft', ctrlKey: true });
    key(element, 'х', { code: 'BracketLeft', ctrlKey: true, type: 'keyup' });
    expect(state.frame.rotation).toBe(-1);
    key(element, '[', { ctrlKey: true, altKey: true, modifierAltGraph: true });
    expect(state.frame.rotation).toBe(-1);
  });

  it('takes Escape before the listeners of the app can see it', () => {
    const { element, state } = focused();
    const wasUsed = vi.fn();
    const listen = (event: KeyboardEvent) => wasUsed(event.defaultPrevented);
    document.addEventListener('keydown', listen);
    pointer(element, 'down', 0, 0);
    pointer(element, 'move', 20, 0);
    key(element, 'Escape');
    document.removeEventListener('keydown', listen);
    expect(wasUsed).toHaveBeenCalledExactlyOnceWith(true);
    expect(state.frame).toEqual(start);
  });

  it('ignores values that are not numbers in a change from code', () => {
    const { state, controller } = focused();
    controller.transform({ x: NaN, y: 30, width: Infinity });
    expect(state.frame).toEqual({ ...start, y: 30 });
  });
});

it('finds the surface around a pressed element when it was not given one', () => {
  const root = document.createElement('div');
  const handle = createSurface({ element: () => root, viewport: () => ({ zoom: 2 }) });
  const withdraw = announceSurface(handle);
  let frame = start;
  const controller = createFrameController({
    options: () => ({
      frame,
      onChange: next => {
        frame = next;
      },
    }),
    surface: () => screenSurface,
    setState: () => undefined,
  });
  const layer = elementWith({
    pointerdown: event => controller.pointerDown('move', event),
    pointerup: controller.pointerUp,
  });
  root.append(layer);
  document.body.append(root);
  pointer(layer, 'down', 0, 0);
  pointer(layer, 'up', 40, 0);
  expect(frame.x).toBe(start.x + 20);
  withdraw();
  pointer(layer, 'down', 0, 0);
  pointer(layer, 'up', 40, 0);
  expect(frame.x).toBe(start.x + 60);
});

it('measures the surface it was given before the one around the pressed element', () => {
  const root = document.createElement('div');
  const inner = createSurface({ element: () => root, viewport: () => ({ zoom: 2 }) });
  const outer = createSurface({ element: () => document.body, viewport: () => ({ zoom: 4 }) });
  const withdraw = announceSurface(inner);
  let frame = start;
  const controller = createFrameController({
    options: () => ({
      frame,
      onChange: next => {
        frame = next;
      },
    }),
    surface: () => outer,
    setState: () => undefined,
  });
  const layer = elementWith({
    pointerdown: event => controller.pointerDown('move', event),
    pointerup: controller.pointerUp,
  });
  root.append(layer);
  document.body.append(root);
  pointer(layer, 'down', 0, 0);
  pointer(layer, 'up', 40, 0);
  expect(frame.x).toBe(start.x + 10);
  withdraw();
});

describe('a frame that is itself a surface', () => {
  const TURNED = 'matrix(0, 1, -1, 0, 0, 0)';

  function turnedSurface() {
    const element = document.createElement('div');
    element.style.transform = TURNED;
    element.getBoundingClientRect = () => ({ left: 0, top: 0, width: 50, height: 100 }) as DOMRect;
    Object.defineProperty(element, 'offsetWidth', { value: 100 });
    Object.defineProperty(element, 'offsetHeight', { value: 50 });
    const withdraw = announceSurface(
      createSurface({ element: () => element, viewport: () => undefined })
    );
    document.body.append(element);
    return { element, withdraw };
  }

  it('moves and resizes in the coordinates around it, not in its own', () => {
    const { element, withdraw } = turnedSurface();
    let frame: Frame = { ...start, rotation: 90 };
    const controller = createFrameController({
      options: () => ({
        frame,
        onChange: next => {
          frame = next;
        },
      }),
      surface: () => screenSurface,
      setState: () => undefined,
    });
    element.dataset.frameable = 'move';
    element.addEventListener('pointerdown', event => controller.pointerDown('move', event));
    element.addEventListener('pointerup', controller.pointerUp);
    pointer(element, 'down', 0, 0);
    pointer(element, 'up', 40, 0);
    expect(frame).toMatchObject({ x: start.x + 40, y: start.y });

    const handle = elementWith({
      pointerdown: event => controller.pointerDown('resize', event, 'e'),
      pointerup: controller.pointerUp,
    });
    element.append(handle);
    pointer(handle, 'down', 0, 0);
    pointer(handle, 'up', 0, 30);
    expect(frame.width).toBeCloseTo(start.width + 30);
    expect(frame.height).toBeCloseTo(start.height);
    withdraw();
  });

  it('is sorted in the coordinates around it', () => {
    const { element, withdraw } = turnedSurface();
    let lists: SortableList<{ id: string }>[] = [{ id: 'list', items: [{ id: 'a' }, { id: 'b' }] }];
    const controller = createSortableController<{ id: string }>({
      options: () => ({
        lists,
        getFrame: ({ id }) => ({ ...start, y: id === 'a' ? 0 : 60 }),
        onChange: next => {
          lists = next;
        },
      }),
      surface: () => screenSurface,
      setState: () => undefined,
    });
    element.addEventListener('pointerdown', event => controller.pointerDown({ id: 'a' }, event));
    pointer(element, 'down', 0, 0);
    pointer(element, 'up', 0, 60);
    expect(lists[0]?.items.map(({ id }) => id)).toEqual(['b', 'a']);
    withdraw();
  });

  it('takes a drawing in its own coordinates', () => {
    const { element, withdraw } = turnedSurface();
    const onDraw = vi.fn<(frame: Frame) => void>();
    const draw = createDrawController({
      options: () => ({ onDraw }),
      surface: () => screenSurface,
      setState: () => undefined,
    });
    element.dataset.frameable = 'move';
    element.addEventListener('pointerdown', draw.pointerDownCapture);
    element.addEventListener('pointerup', draw.pointerUp);
    pointer(element, 'down', 50, 0);
    pointer(element, 'up', 30, 60);
    const [drawn] = onDraw.mock.lastCall ?? [];
    expect(drawn?.width).toBeCloseTo(60);
    expect(drawn?.height).toBeCloseTo(20);
    withdraw();
  });
});

describe('a callback that throws at the release', () => {
  const ends = (transactions: { mock: { calls: { phase: string }[][] } }) =>
    transactions.mock.calls.at(-1)?.[0]?.phase;
  const quietly = (act: () => void) => {
    const onError = (event: ErrorEvent) => event.preventDefault();
    window.addEventListener('error', onError);
    act();
    window.removeEventListener('error', onError);
  };

  it('does not keep the end of a drag from the app', async () => {
    const onTransaction = transactionSpy();
    let frame = start;
    const controller = createFrameController({
      options: () => ({
        frame,
        onTransaction,
        snap: snapToFrames([{ ...start, x: 100, y: 300 }]),
        onChange: next => {
          frame = next;
        },
        onGuidesChange: guides => {
          if (guides.length === 0) throw new Error('from the app');
        },
      }),
      surface: () => screenSurface,
      setState: () => undefined,
    });
    const layer = elementWith({
      pointerdown: event => controller.pointerDown('move', event),
      pointermove: controller.pointerMove,
      pointerup: controller.pointerUp,
    });
    document.body.append(layer);
    pointer(layer, 'down', 0, 0);
    pointer(layer, 'move', 89, 0);
    await nextFrame();
    quietly(() => pointer(layer, 'up', 89, 0));
    expect(ends(onTransaction)).toBe('end');
  });

  it('does not leave a sorted item in the air', () => {
    const lists = [{ id: 'list', items: [{ id: 'a' }, { id: 'b' }] }];
    const onTransaction = vi.fn<(transaction: { phase: string }) => void>();
    const controller = createSortableController<{ id: string }>({
      options: () => ({
        lists,
        onTransaction,
        getFrame: ({ id }) => ({ ...start, y: id === 'a' ? 0 : 60 }),
        onChange: () => undefined,
        canDrop: () => {
          throw new Error('from the app');
        },
      }),
      surface: () => screenSurface,
      setState: () => undefined,
    });
    const card = elementWith({ pointerdown: event => controller.pointerDown({ id: 'a' }, event) });
    document.body.append(card);
    pointer(card, 'down', 0, 0);
    quietly(() => pointer(card, 'up', 0, 60));
    expect(ends(onTransaction)).toBe('end');
  });
});

it('keeps Alt and an arrow from the browser on a frame that cannot be resized', () => {
  const controller = createFrameController({
    options: () => ({ frame: start, onChange: vi.fn(), constraints: { operations: ['move'] } }),
    surface: () => screenSurface,
    setState: () => undefined,
  });
  const layer = elementWith({ keydown: controller.keyDown });
  document.body.append(layer);
  expect(key(layer, 'ArrowLeft', { altKey: true }).defaultPrevented).toBe(true);
});

it.each([
  { width: 100, height: 80, skewX: 30, maxWidth: 111, x: 18, y: 10, dx: 14, dy: 7 },
  { width: 80, height: 100, skewY: 30, maxHeight: 111, x: 10, y: 18, dx: 7, dy: 14 },
])(
  'keeps the fixed corner of a slanted frame when a limit refuses its snap: %o',
  ({ x, y, dx, dy, maxWidth = Infinity, maxHeight = Infinity, ...shape }) => {
    const slanted: Frame = { x: 100, y: 100, rotation: 0, ...shape };
    const box = aabb(slanted);
    let frame = slanted;
    const controller = createFrameController({
      options: () => ({
        frame,
        onChange: next => {
          frame = next;
        },
        constraints: { maxWidth, maxHeight },
        snapThreshold: 6,
        snap: snapToLines([
          { axis: 'x', position: box.x + box.width + x },
          { axis: 'y', position: box.y + box.height + y },
        ]),
      }),
      surface: () => screenSurface,
      setState: () => undefined,
    });
    const handle = elementWith({
      pointerdown: event => controller.pointerDown('resize', event, 'se'),
      pointerup: controller.pointerUp,
    });
    document.body.append(handle);
    pointer(handle, 'down', 0, 0);
    pointer(handle, 'up', dx, dy);
    expect(frame.width).toBeLessThanOrEqual(maxWidth);
    expect(frame.height).toBeLessThanOrEqual(maxHeight);
    expect(frame.width * frame.height).toBeGreaterThan(slanted.width * slanted.height);
    const [before, after] = [corners(slanted)[0], corners(frame)[0]];
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  }
);
