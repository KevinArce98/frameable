import { afterEach, describe, expect, it } from 'vitest';
import type { Frame, Viewport } from 'frameable-core';
import {
  createSelectionController,
  createSurface,
  createViewportController,
  screenSurface,
} from '../src';
import { elementWith, key, nextFrame, pointer } from './helpers';

const items: { id: string; frame: Frame }[] = [
  { id: 'a', frame: { x: 10, y: 10, width: 40, height: 40, rotation: 0 } },
  { id: 'b', frame: { x: 100, y: 10, width: 40, height: 40, rotation: 0 } },
];

it('sweeps a marquee over a scaled surface', async () => {
  let selected: string[] = [];
  let marquee: Frame | null = null;
  const surface = createSurface({
    element: () => document.createElement('div'),
    viewport: () => ({ zoom: 2 }),
  });
  const controller = createSelectionController({
    options: () => ({
      items,
      selected,
      getFrame: item => item.frame,
      onChange: ids => {
        selected = ids;
      },
    }),
    surface: () => surface,
    setState: next => {
      marquee = next;
    },
  });
  const element = elementWith({
    pointerdown: controller.pointerDown,
    pointermove: controller.pointerMove,
    pointerup: controller.pointerUp,
    pointercancel: controller.pointerCancel,
  });
  pointer(element, 'down', 0, 0);
  pointer(element, 'move', 120, 120);
  await nextFrame();
  expect(marquee).toMatchObject({ width: 60, height: 60 });
  expect(selected).toEqual(['a']);
  pointer(element, 'up', 240, 120);
  expect(marquee).toBeNull();
  expect(selected).toEqual(['a', 'b']);
});

describe('a press that selects an item', () => {
  const finger = { pointerType: 'touch', isPrimary: true, buttons: 1 };

  function setup(initial: string[] = ['b']) {
    const state = { selected: initial };
    const selection = createSelectionController({
      options: () => ({
        items,
        selected: state.selected,
        getFrame: item => item.frame,
        onChange: ids => {
          state.selected = ids;
        },
      }),
      surface: () => screenSurface,
      setState: () => undefined,
    });
    const item = elementWith({
      pointerdown: event => selection.itemPointerDownCapture('a', event),
    });
    const canvas = elementWith({});
    canvas.append(item);
    document.body.append(canvas);
    let viewport: Viewport = {};
    const surface = createSurface({ element: () => canvas, viewport: () => viewport });
    const controller = createViewportController({
      options: () => ({
        viewport,
        panOnDrag: 'background',
        onChange: next => {
          viewport = next;
        },
      }),
      surface: () => surface,
      setState: () => undefined,
    });
    controller.connect();
    cleanups.push(controller.disconnect, selection.cancel);
    return { state, item, canvas, viewport: () => viewport };
  }

  const cleanups: (() => void)[] = [];

  afterEach(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
    document.body.replaceChildren();
  });

  it('gives the selection back when the finger pans the canvas', () => {
    const { state, item, viewport } = setup();
    pointer(item, 'down', 20, 20, finger);
    expect(state.selected).toEqual(['a']);
    pointer(item, 'move', 60, 20, finger);
    expect(viewport().pan).toEqual({ x: 40, y: 0 });
    expect(state.selected).toEqual(['b']);
    pointer(item, 'up', 60, 20, finger);
    expect(state.selected).toEqual(['b']);
  });

  it('gives it back when the browser scrolls or two fingers zoom', () => {
    const { state, item, canvas } = setup();
    pointer(item, 'down', 20, 20, finger);
    pointer(item, 'cancel', 20, 20, finger);
    expect(state.selected).toEqual(['b']);
    const second = { ...finger, pointerId: 2, isPrimary: false };
    pointer(item, 'down', 20, 20, finger);
    pointer(canvas, 'down', 120, 20, second);
    expect(state.selected).toEqual(['a']);
    pointer(canvas, 'move', 160, 20, second);
    expect(state.selected).toEqual(['b']);
  });

  it('keeps a tap, and a selection that changed meanwhile', () => {
    const { state, item } = setup();
    pointer(item, 'down', 20, 20, finger);
    pointer(item, 'up', 20, 20, finger);
    pointer(item, 'cancel', 20, 20, finger);
    expect(state.selected).toEqual(['a']);
    state.selected = [];
    pointer(item, 'down', 20, 20, finger);
    state.selected = ['a', 'b'];
    pointer(item, 'cancel', 20, 20, finger);
    expect(state.selected).toEqual(['a', 'b']);
  });
});

it('starts a marquee on a frame that is disabled, not on one that is not', () => {
  const press = (attributes: Record<string, string>) => {
    let marquee: Frame | null = null;
    const controller = createSelectionController({
      options: () => ({
        items,
        selected: [],
        getFrame: item => item.frame,
        onChange: () => undefined,
      }),
      surface: () => screenSurface,
      setState: next => {
        marquee ??= next;
      },
    });
    const canvas = elementWith({
      pointerdown: controller.pointerDown,
      pointermove: controller.pointerMove,
      pointerup: controller.pointerUp,
    });
    const frame = document.createElement('div');
    for (const [name, value] of Object.entries(attributes)) frame.setAttribute(name, value);
    canvas.append(frame);
    pointer(frame, 'down', 0, 0);
    pointer(frame, 'move', 30, 30);
    return new Promise<Frame | null>(resolve => {
      requestAnimationFrame(() => resolve(marquee));
    });
  };
  return Promise.all([
    expect(press({ 'data-frameable': 'move' })).resolves.toBeNull(),
    expect(
      press({ 'data-frameable': 'move', 'data-frameable-disabled': '' })
    ).resolves.not.toBeNull(),
  ]);
});

it('does not take a press whose release got lost for a click', () => {
  let selected = ['a'];
  const controller = createSelectionController({
    options: () => ({
      items,
      selected,
      getFrame: item => item.frame,
      onChange: ids => {
        selected = ids;
      },
    }),
    surface: () => screenSurface,
    setState: () => undefined,
  });
  const canvas = document.body.appendChild(
    elementWith({
      pointerdown: controller.pointerDown,
      pointerup: controller.pointerUp,
      keydown: controller.keyDown,
    })
  );
  const press = { pointerType: 'touch', isPrimary: true, buttons: 1 };
  pointer(canvas, 'down', 300, 300, { ...press, pointerId: 1 });
  pointer(canvas, 'down', 300, 300, { ...press, pointerId: 2, shiftKey: true });
  expect(selected).toEqual(['a']);
  expect(key(canvas, 'a', { ctrlKey: true }).defaultPrevented).toBe(false);
  pointer(canvas, 'up', 300, 300, { ...press, pointerId: 2, shiftKey: true });
  expect(selected).toEqual(['a']);
  key(canvas, 'a', { ctrlKey: true });
  expect(selected).toEqual(['a', 'b']);
});

describe('from the keyboard', () => {
  afterEach(() => document.body.replaceChildren());

  function setup(initial: string[] = [], disabled = false) {
    const state = { selected: initial };
    const controller = createSelectionController({
      options: () => ({
        items,
        disabled,
        selected: state.selected,
        getFrame: item => item.frame,
        onChange: ids => {
          state.selected = ids;
        },
      }),
      surface: () => createSurface({ element: () => null, viewport: () => undefined }),
      setState: () => undefined,
    });
    const surface = elementWith({
      pointerdown: controller.pointerDown,
      pointermove: controller.pointerMove,
      keydown: controller.keyDown,
    });
    const itemElement = (id: string) => {
      const item = document.createElement('div');
      item.setAttribute('data-frameable-item', id);
      surface.append(item);
      return item;
    };
    const [a, b] = [itemElement('a'), itemElement('b')];
    document.body.append(surface);
    const tap = (target: EventTarget, init: KeyboardEventInit = {}) => {
      key(target, ' ', init);
      key(target, ' ', { ...init, type: 'keyup' });
    };
    return { state, controller, surface, a, b, tap };
  }

  it('selects the focused item with Space and toggles it with Shift', () => {
    const { state, a, b, tap } = setup();
    expect(key(a, ' ').defaultPrevented).toBe(true);
    expect(state.selected).toEqual([]);
    key(a, ' ', { type: 'keyup' });
    expect(state.selected).toEqual(['a']);
    tap(b, { shiftKey: true });
    expect(state.selected).toEqual(['a', 'b']);
    tap(a, { shiftKey: true });
    expect(state.selected).toEqual(['b']);
    tap(a);
    expect(state.selected).toEqual(['a']);
  });

  it('leaves Space alone when it panned the canvas or another key came up', () => {
    const { state, a } = setup();
    key(a, ' ');
    key(a, 'Shift', { type: 'keyup' });
    expect(state.selected).toEqual([]);
    window.addEventListener('keyup', event => event.preventDefault(), {
      once: true,
      capture: true,
    });
    key(a, ' ', { type: 'keyup' });
    key(a, ' ', { type: 'keyup' });
    expect(state.selected).toEqual([]);
  });

  it('knows the A key of a layout that types another letter there', () => {
    const { state, surface } = setup();
    key(surface, 'ф', { ctrlKey: true, code: 'KeyA' });
    expect(state.selected).toEqual(['a', 'b']);
  });

  it.each(['metaKey', 'ctrlKey'])('selects everything with %s and A', modifier => {
    const { state, surface } = setup();
    expect(key(surface, 'a').defaultPrevented).toBe(false);
    expect(key(surface, 'a', { [modifier]: true }).defaultPrevented).toBe(true);
    expect(state.selected).toEqual(['a', 'b']);
  });

  it('clears with Escape, unless Escape cancels an interaction', () => {
    const { state, a, surface } = setup(['a']);
    const cancelDrag = (event: Event) => event.preventDefault();
    window.addEventListener('keydown', cancelDrag, { once: true });
    key(a, 'Escape');
    expect(state.selected).toEqual(['a']);
    pointer(surface, 'down', 200, 200);
    key(surface, 'Escape');
    expect(state.selected).toEqual(['a']);
    key(a, 'Escape');
    expect(state.selected).toEqual([]);
  });

  it('ignores keys typed in a field, handled keys and a disabled selection', () => {
    const { state, a, tap } = setup(['b']);
    const input = document.createElement('input');
    a.append(input);
    key(input, 'a', { ctrlKey: true });
    key(input, 'Escape');
    tap(input);
    a.addEventListener('keydown', event => event.preventDefault(), { once: true });
    key(a, 'Escape');
    expect(state.selected).toEqual(['b']);
    const off = setup([], true);
    key(off.surface, 'a', { ctrlKey: true });
    expect(off.state.selected).toEqual([]);
  });
});

describe('an additive selection', () => {
  function setup(initial: string[]) {
    const state = { selected: initial };
    const selection = createSelectionController({
      options: () => ({
        items,
        selected: state.selected,
        additive: true,
        getFrame: item => item.frame,
        onChange: ids => {
          state.selected = ids;
        },
      }),
      surface: () => screenSurface,
      setState: () => undefined,
    });
    const canvas = elementWith({
      pointerdown: selection.pointerDown,
      pointermove: selection.pointerMove,
      pointerup: selection.pointerUp,
    });
    const itemOf = (id: string) => {
      const item = elementWith({
        pointerdown: event => selection.itemPointerDownCapture(id, event),
      });
      item.dataset.frameableItem = id;
      canvas.append(item);
      return item;
    };
    document.body.append(canvas);
    return { state, canvas, a: itemOf('a'), b: itemOf('b') };
  }

  const tap = async (target: Element, x = 0) => {
    pointer(target, 'down', x, 0);
    pointer(target, 'up', x, 0);
    await new Promise(resolve => setTimeout(resolve));
  };

  it('adds and removes an item with each tap, without a key', async () => {
    const { state, a, b } = setup([]);
    await tap(a);
    await tap(b);
    expect(state.selected).toEqual(['a', 'b']);
    await tap(a);
    expect(state.selected).toEqual(['b']);
  });

  it('keeps the selection on a tap outside and adds what a marquee touches', async () => {
    const { state, canvas } = setup(['a']);
    await tap(canvas, 300);
    expect(state.selected).toEqual(['a']);
    pointer(canvas, 'down', 90, 0);
    pointer(canvas, 'move', 150, 60);
    pointer(canvas, 'up', 150, 60);
    expect(state.selected).toEqual(['a', 'b']);
  });
});

describe('a click on a disabled frame', () => {
  const clickAt = async (
    x: number,
    start: string[],
    init: PointerEventInit = {},
    hasCover = true
  ) => {
    let selected = start;
    const changes: string[][] = [];
    const controller = createSelectionController({
      options: () => ({
        items,
        selected,
        getFrame: item => item.frame,
        onChange: ids => {
          selected = ids;
          changes.push(ids);
        },
      }),
      surface: () => screenSurface,
      setState: () => undefined,
    });
    const canvas = elementWith({
      pointerdown: controller.pointerDown,
      pointerup: controller.pointerUp,
    });
    canvas.addEventListener('pointerdown', controller.pointerDownCapture, true);
    const cover = document.createElement('div');
    cover.dataset.frameable = 'move';
    cover.dataset.frameableDisabled = '';
    canvas.append(cover);
    document.body.append(canvas);
    const pressed = hasCover ? cover : canvas;
    pointer(pressed, 'down', x, 20, init);
    pointer(pressed, 'up', x, 20, init);
    await new Promise(resolve => setTimeout(resolve));
    return changes;
  };

  it('selects what it covers, like a click without the frame', async () => {
    expect(await clickAt(20, ['a', 'b'])).toEqual([['a']]);
    expect(await clickAt(20, ['b'])).toEqual([['a']]);
    expect(await clickAt(20, ['a'])).toEqual([]);
  });

  it('leaves a click on the canvas itself as it was', async () => {
    expect(await clickAt(20, ['a', 'b'], {}, false)).toEqual([[]]);
  });

  it('clears the selection when it covers nothing there', async () => {
    expect(await clickAt(70, ['a', 'b'])).toEqual([[]]);
    expect(await clickAt(70, ['a', 'b'], { shiftKey: true })).toEqual([]);
  });
});
