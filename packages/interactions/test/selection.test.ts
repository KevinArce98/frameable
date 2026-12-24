import { afterEach, describe, expect, it } from 'vitest';
import type { Frame } from 'frameable-core';
import { createSelectionController, createSurface } from '../src';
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
