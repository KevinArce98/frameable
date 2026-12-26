import { describe, expect, it, vi } from 'vitest';
import type { AnyTransaction, Frame, Matrix, SortableList, Warp } from 'frameable-core';
import {
  createFrameController,
  createPinchController,
  createSelectionController,
  createSortableController,
  createWarpController,
} from '../src';
import type { PointerInput, SurfaceHandle } from '../src';
import { elementWith, key, nextFrame, pointer, start } from './helpers';

type Settings = { dragThreshold?: number; onChange?: () => void };

type Subject = {
  element: HTMLElement;
  cancel: () => void;
  phases: () => string[];
  value: () => unknown;
  scrollBy: (pixels: number) => void;
};

type Wiring = Settings & {
  surface: () => SurfaceHandle;
  setState: () => void;
  onTransaction: (transaction: AnyTransaction) => void;
};

type Handlers = Parameters<typeof elementWith>[0];

type Wired = { handlers: Handlers; cancel: () => void; value: () => unknown };

type Item = { id: string; frame: Frame };

const HELD = { buttons: 1 };

function movableSurface() {
  const matrix: Matrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
  const listeners = new Set<() => void>();
  const surface: SurfaceHandle = {
    getMatrix: () => ({ ...matrix }),
    element: () => null,
    invalidate: () => undefined,
    subscribe: listener => {
      const notify = () => listener();
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
  };
  const scrollBy = (pixels: number) => {
    matrix.e -= pixels;
    for (const listener of listeners) listener();
  };
  return { surface, scrollBy, isWatched: () => listeners.size > 0 };
}

function wireFrame(kind: 'move' | 'resize' | 'rotate') {
  return ({ onChange, ...wiring }: Wiring): Wired => {
    let frame = start;
    const controller = createFrameController({
      ...wiring,
      options: () => ({
        ...wiring,
        frame,
        onChange: next => {
          frame = next;
          onChange?.();
        },
      }),
    });
    const handle = kind === 'resize' ? 'se' : undefined;
    return {
      handlers: {
        pointerdown: event => controller.pointerDown(kind, event, handle),
        pointermove: controller.pointerMove,
        pointerup: controller.pointerUp,
        pointercancel: controller.pointerCancel,
      },
      cancel: controller.cancel,
      value: () => frame,
    };
  };
}

function wireMarquee({ onChange, ...wiring }: Wiring): Wired {
  let selected: string[] = ['far'];
  const items: Item[] = [
    { id: 'near', frame: { ...start, x: 20 } },
    { id: 'next', frame: { ...start, x: 60 } },
  ];
  const controller = createSelectionController<Item>({
    ...wiring,
    options: () => ({
      ...wiring,
      items,
      selected,
      getFrame: item => item.frame,
      onChange: next => {
        selected = next;
        onChange?.();
      },
    }),
  });
  return {
    handlers: {
      pointerdown: controller.pointerDown,
      pointermove: controller.pointerMove,
      pointerup: controller.pointerUp,
      pointercancel: controller.pointerCancel,
    },
    cancel: controller.cancel,
    value: () => selected,
  };
}

function wireWarp({ onChange, ...wiring }: Wiring): Wired {
  let warp: Warp = {};
  const controller = createWarpController({
    ...wiring,
    options: () => ({
      ...wiring,
      frame: start,
      warp,
      onChange: next => {
        warp = next;
        onChange?.();
      },
    }),
  });
  return {
    handlers: { pointerdown: event => controller.pointerDown('se', event) },
    cancel: controller.cancel,
    value: () => warp,
  };
}

function wireSortable({ onChange, ...wiring }: Wiring): Wired {
  let lists: SortableList<{ id: string }>[] = [
    { id: 'list', direction: 'horizontal', items: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] },
  ];
  const controller = createSortableController<{ id: string }>({
    ...wiring,
    options: () => ({
      ...wiring,
      lists,
      getFrame: ({ id }) => ({
        ...start,
        width: 30,
        x: 40 * (lists[0]?.items.findIndex(item => item.id === id) ?? 0),
      }),
      onChange: next => {
        lists = next;
        onChange?.();
      },
    }),
  });
  return {
    handlers: { pointerdown: event => controller.pointerDown({ id: 'a' }, event) },
    cancel: controller.cancel,
    value: () => lists.flatMap(({ items }) => items.map(({ id }) => id)).join(''),
  };
}

const controllers: [string, (wiring: Wiring) => Wired][] = [
  ['a frame', wireFrame('move')],
  ['a handle', wireFrame('resize')],
  ['a rotation', wireFrame('rotate')],
  ['a marquee', wireMarquee],
  ['a warped corner', wireWarp],
  ['a sortable item', wireSortable],
];

describe.each(controllers)('dragging %s', (_, wire) => {
  function place(settings: Settings = {}): Subject & { isWatched: () => boolean } {
    const phases: string[] = [];
    const { surface, ...movable } = movableSurface();
    const { handlers, ...wired } = wire({
      ...settings,
      surface: () => surface,
      setState: () => undefined,
      onTransaction: ({ phase }) => phases.push(phase),
    });
    const element = document.body.appendChild(elementWith(handlers));
    return { ...wired, ...movable, element, phases: () => phases };
  }

  async function dragTo(element: Element, x: number, y = 0) {
    pointer(element, 'down', 0, 0, HELD);
    pointer(element, 'move', x, y, HELD);
    await nextFrame();
  }

  it('starts at the threshold and not before', () => {
    const { element, phases } = place({ dragThreshold: 10 });
    pointer(element, 'down', 0, 0, HELD);
    pointer(element, 'move', 9, 0, HELD);
    expect(phases()).toEqual([]);
    pointer(element, 'move', 10, 0, HELD);
    expect(phases()).toEqual(['start']);
  });

  it('never starts without moving, even without a threshold', () => {
    const { element, phases } = place({ dragThreshold: 0 });
    pointer(element, 'down', 0, 0, HELD);
    pointer(element, 'move', 0, 0, HELD);
    expect(phases()).toEqual([]);
  });

  it('starts, updates and ends on a release that comes before any move', () => {
    const { element, phases, value } = place();
    const before = value();
    pointer(element, 'down', 0, 0, HELD);
    pointer(element, 'up', 45, 0);
    expect(phases()).toEqual(['start', 'end']);
    expect(value()).not.toEqual(before);
  });

  it('changes once per animation frame, to where the pointer is by then', async () => {
    const onChange = vi.fn();
    const { element, phases, value } = place({ onChange });
    pointer(element, 'down', 0, 0, HELD);
    for (const x of [10, 20, 45]) pointer(element, 'move', x, 0, HELD);
    expect(onChange).not.toHaveBeenCalled();
    await nextFrame();
    expect(onChange).toHaveBeenCalledOnce();
    expect(phases()).toEqual(['start', 'update']);
    const reached = value();
    pointer(element, 'up', 45, 0);
    expect(value()).toEqual(reached);
    expect(phases()).toEqual(['start', 'update', 'end']);
  });

  it('follows the pointer outside of the element and ends there', async () => {
    const { element, phases, value } = place();
    const before = value();
    pointer(element, 'down', 0, 0, HELD);
    pointer(document.body, 'move', 45, 0, HELD);
    await nextFrame();
    expect(value()).not.toEqual(before);
    pointer(document.body, 'up', 45, 0);
    expect(phases()).toEqual(['start', 'update', 'end']);
  });

  it('ends where it was when the release was never seen', async () => {
    const { element, phases, value } = place();
    await dragTo(element, 45);
    const reached = value();
    pointer(document.body, 'move', 300, 0, { pointerType: 'mouse', buttons: 0 });
    expect(value()).toEqual(reached);
    expect(phases()).toEqual(['start', 'update', 'end']);
  });

  it.each<[string, (subject: Subject) => unknown]>([
    ['Escape', () => key(window, 'Escape')],
    ['the browser', ({ element }) => pointer(element, 'cancel', 45, 0)],
    ['the browser, elsewhere', () => pointer(document.body, 'cancel', 45, 0)],
    ['the app', ({ cancel }) => cancel()],
  ])('goes back when it is cancelled by %s', async (_cause, stop) => {
    const subject = place();
    const before = subject.value();
    await dragTo(subject.element, 45);
    expect(subject.value()).not.toEqual(before);
    stop(subject);
    expect(subject.value()).toEqual(before);
    expect(subject.element.releasePointerCapture).toHaveBeenCalledExactlyOnceWith(1);
    pointer(subject.element, 'move', 90, 0, HELD);
    pointer(subject.element, 'up', 90, 0);
    expect(subject.phases()).toEqual(['start', 'update', 'cancel']);
  });

  it('does not start after the app cancels the press', async () => {
    const { element, phases, cancel } = place();
    pointer(element, 'down', 0, 0, HELD);
    cancel();
    pointer(element, 'move', 45, 0, HELD);
    pointer(element, 'up', 45, 0);
    expect(phases()).toEqual([]);
  });

  it('keeps Escape for itself while it lasts, and only then', async () => {
    const { element, phases } = place();
    await dragTo(element, 45);
    key(window, 'Escape', { type: 'keyup' });
    expect(phases()).toEqual(['start', 'update']);
    expect(key(window, 'Escape').defaultPrevented).toBe(true);
    pointer(element, 'up', 45, 0);
    expect(key(window, 'Escape').defaultPrevented).toBe(false);
  });

  it('ignores the other pointers', async () => {
    const { element, phases, value } = place();
    const other = { pointerId: 2, isPrimary: false, buttons: 1 };
    await dragTo(element, 45);
    const reached = value();
    pointer(element, 'down', 0, 0, other);
    pointer(element, 'move', 200, 0, other);
    pointer(element, 'up', 200, 0, other);
    pointer(element, 'cancel', 200, 0, other);
    await nextFrame();
    expect(value()).toEqual(reached);
    expect(phases()).toEqual(['start', 'update']);
  });

  it('hears the pointer although the app keeps its events from the page', async () => {
    const { element, phases } = place();
    for (const type of ['pointermove', 'pointerup'])
      element.addEventListener(type, event => event.stopPropagation());
    await dragTo(element, 45);
    pointer(element, 'up', 45, 0);
    expect(phases()).toEqual(['start', 'update', 'end']);
  });

  it('lets a new press take over from one whose release got lost', async () => {
    const { element, phases, isWatched } = place();
    await dragTo(element, 45);
    const next = { pointerId: 9, isPrimary: true, buttons: 1 };
    pointer(element, 'down', 0, 0, next);
    expect(phases()).toEqual(['start', 'update', 'end']);
    pointer(element, 'move', 45, 0, next);
    expect(phases().slice(3)).toEqual(['start']);
    pointer(element, 'up', 45, 0, next);
    expect(phases().slice(3)).toEqual(['start', 'end']);
    expect(isWatched()).toBe(false);
  });

  it('moves with the surface while the pointer rests', async () => {
    const { element, value, scrollBy } = place();
    await dragTo(element, 15, 15);
    const before = value();
    scrollBy(60);
    await nextFrame();
    expect(value()).not.toEqual(before);
  });

  it('works when the browser refuses to capture the pointer', async () => {
    const { element, phases } = place();
    element.setPointerCapture = () => {
      throw new DOMException('No such pointer', 'NotFoundError');
    };
    await dragTo(element, 45);
    pointer(element, 'up', 45, 0);
    expect(phases()).toEqual(['start', 'update', 'end']);
  });

  it('gives its pointer to a pinch', async () => {
    const { element, phases, value } = place();
    const before = value();
    const { pointerDownCapture } = createPinchController({
      options: () => ({ frame: start, onChange: () => undefined, controllers: [] }),
      surface: () => movableSurface().surface,
      setState: () => undefined,
    });
    const listen = (event: Event) => pointerDownCapture(event as unknown as PointerInput);
    document.body.addEventListener('pointerdown', listen, { capture: true });
    const finger = (pointerId: number) => ({
      pointerId,
      pointerType: 'touch',
      isPrimary: pointerId === 1,
      buttons: 1,
    });
    pointer(element, 'down', 0, 0, finger(1));
    pointer(element, 'move', 45, 0, finger(1));
    await nextFrame();
    pointer(element, 'down', 100, 100, finger(2));
    document.body.removeEventListener('pointerdown', listen, { capture: true });
    expect(value()).toEqual(before);
    expect(phases()).toEqual(['start', 'update', 'cancel']);
  });

  it('still ends when the last change throws', () => {
    const { element, phases } = place({
      onChange: () => {
        throw new Error('refused');
      },
    });
    const onError = vi.fn((event: ErrorEvent) => event.preventDefault());
    window.addEventListener('error', onError);
    pointer(element, 'down', 0, 0, HELD);
    pointer(element, 'up', 45, 0);
    window.removeEventListener('error', onError);
    expect(onError).toHaveBeenCalled();
    expect(phases()).toEqual(['start', 'end']);
  });

  it.each<[string, (subject: Subject) => unknown]>([
    ['a press', ({ element }) => pointer(element, 'up', 0, 0)],
    ['a release', ({ element }) => pointer(element, 'up', 45, 0)],
    ['Escape', () => key(window, 'Escape')],
    ['a lost release', () => pointer(document.body, 'move', 0, 0, { pointerType: 'mouse' })],
  ])('leaves nothing listening after %s', async (cause, stop) => {
    const listening = new Set<unknown>();
    const { addEventListener, removeEventListener } = window;
    vi.spyOn(window, 'addEventListener').mockImplementation(
      (type: string, listener: unknown, options?: boolean | AddEventListenerOptions) => {
        const entry = `${type} ${String(listener)}`;
        listening.add(entry);
        const signal = typeof options === 'object' ? options.signal : undefined;
        signal?.addEventListener('abort', () => listening.delete(entry));
        addEventListener.call(window, type, listener as EventListener, options);
      }
    );
    vi.spyOn(window, 'removeEventListener').mockImplementation(
      (type: string, listener: unknown, options?: boolean | EventListenerOptions) => {
        listening.delete(`${type} ${String(listener)}`);
        removeEventListener.call(window, type, listener as EventListener, options);
      }
    );
    const subject = place();
    pointer(subject.element, 'down', 0, 0, HELD);
    if (cause !== 'a press') pointer(subject.element, 'move', 45, 0, HELD);
    expect(listening.size).toBeGreaterThan(0);
    expect(subject.isWatched()).toBe(true);
    stop(subject);
    pointer(document.body, 'up', 45, 0);
    await new Promise(resolve => setTimeout(resolve));
    expect([...listening]).toEqual([]);
    expect(subject.isWatched()).toBe(false);
  });
});

it('captures the pointer of a marquee only once it moves, so that a click keeps its target', () => {
  const { surface } = movableSurface();
  const wiring = {
    surface: () => surface,
    setState: () => undefined,
    onTransaction: () => undefined,
  };
  const marquee = elementWith(wireMarquee(wiring).handlers);
  const corner = elementWith(wireWarp(wiring).handlers);
  document.body.append(marquee, corner);
  pointer(corner, 'down', 0, 0, HELD);
  expect(corner.setPointerCapture).toHaveBeenCalledExactlyOnceWith(1);
  pointer(corner, 'up', 0, 0);
  pointer(marquee, 'down', 0, 0, HELD);
  expect(marquee.setPointerCapture).not.toHaveBeenCalled();
  pointer(marquee, 'move', 45, 0, HELD);
  expect(marquee.setPointerCapture).toHaveBeenCalledExactlyOnceWith(1);
});

it('leaves a marquee where it is while the app prevents the moves', async () => {
  const { surface } = movableSurface();
  const { handlers, value } = wireMarquee({
    surface: () => surface,
    setState: () => undefined,
    onTransaction: () => undefined,
  });
  const element = document.body.appendChild(elementWith({}));
  const prevent = (event: Event) => event.preventDefault();
  element.addEventListener('pointermove', prevent);
  for (const [type, handler] of Object.entries(handlers))
    element.addEventListener(type, event => handler(event as PointerEvent & KeyboardEvent));
  pointer(element, 'down', 0, 0, HELD);
  pointer(element, 'move', 45, 15, HELD);
  await nextFrame();
  expect(value()).toEqual(['far']);
  element.removeEventListener('pointermove', prevent);
  pointer(element, 'move', 45, 15, HELD);
  await nextFrame();
  expect(value()).toEqual(['near']);
});
