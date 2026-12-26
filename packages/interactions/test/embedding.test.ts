import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Frame, SortableList } from 'frameable-core';
import {
  createFrameController,
  createSelectionController,
  createSortableController,
  createSurface,
  createViewportController,
} from '../src';
import type { PointerInput } from '../src';
import { elementWith, key, nextFrame, phasesOf, pointer, start, transactionSpy } from './helpers';

type Item = { id: string };

afterEach(() => {
  document.body.replaceChildren();
});

const surfaceOf = (element: HTMLElement | null) =>
  createSurface({ element: () => element, viewport: () => undefined });

function frameIn(element: Element) {
  let frame: Frame = start;
  const onTransaction = transactionSpy();
  const controller = createFrameController({
    options: () => ({
      frame,
      onTransaction,
      onChange: next => {
        frame = next;
      },
    }),
    surface: () => surfaceOf(null),
    setState: () => undefined,
  });
  Object.assign(element, { setPointerCapture: vi.fn(), releasePointerCapture: vi.fn() });
  const listen = (type: string, listener: (event: PointerInput) => void) =>
    element.addEventListener(type, event => listener(event as PointerEvent));
  listen('pointerdown', event => controller.pointerDown('move', event));
  listen('pointermove', controller.pointerMove);
  listen('pointerup', controller.pointerUp);
  element.addEventListener('keydown', event => controller.keyDown(event as KeyboardEvent));
  return { frame: () => frame, onTransaction };
}

const dragBy = (target: EventTarget, distance: number) => {
  pointer(target, 'down', 0, 0, { composed: true });
  pointer(target, 'move', distance, 0, { composed: true });
  pointer(target, 'up', distance, 0, { composed: true });
};

describe('web components', () => {
  const fieldIn = (parent: Element) => {
    const host = parent.appendChild(document.createElement('x-field'));
    return host.attachShadow({ mode: 'open' }).appendChild(document.createElement('input'));
  };
  const press = (target: EventTarget, name: string, init: KeyboardEventInit = {}) =>
    key(target, name, { composed: true, ...init });

  it('leaves a press on their inputs alone and drags from the rest', () => {
    const box = document.body.appendChild(document.createElement('div'));
    const { frame } = frameIn(box);
    const input = fieldIn(box);
    expect(pointer(input, 'down', 0, 0, { composed: true }).defaultPrevented).toBe(false);
    dragBy(input, 30);
    expect(frame()).toEqual(start);
    dragBy(input.getRootNode(), 30);
    expect(frame().x).toBe(40);
  });

  it('lets their inputs take a space and does not get ready to pan', () => {
    const canvas = document.body.appendChild(document.createElement('div'));
    const setState = vi.fn();
    const controller = createViewportController({
      options: () => ({ viewport: { zoom: 1 }, onChange: () => undefined }),
      surface: () => surfaceOf(canvas),
      setState,
    });
    controller.connect();
    expect(press(fieldIn(canvas), ' ').defaultPrevented).toBe(false);
    expect(setState).not.toHaveBeenCalled();
    expect(press(canvas, ' ').defaultPrevented).toBe(true);
    expect(setState).toHaveBeenLastCalledWith('ready');
    controller.disconnect();
  });

  it('does not pan with the wheel over an ignored part of them', () => {
    const canvas = document.body.appendChild(document.createElement('div'));
    const onChange = vi.fn();
    const controller = createViewportController({
      options: () => ({ viewport: { zoom: 1 }, onChange }),
      surface: () => surfaceOf(canvas),
      setState: () => undefined,
    });
    controller.connect();
    const input = fieldIn(canvas);
    input.toggleAttribute('data-frameable-ignore');
    const wheel = () =>
      input.dispatchEvent(
        new WheelEvent('wheel', { deltaY: 10, bubbles: true, composed: true, cancelable: true })
      );
    wheel();
    expect(onChange).not.toHaveBeenCalled();
    input.toggleAttribute('data-frameable-ignore');
    wheel();
    expect(onChange).toHaveBeenCalledOnce();
    controller.disconnect();
  });

  it('keeps the selection keys inside their inputs', () => {
    const onChange = vi.fn();
    const { keyDown } = createSelectionController<Item>({
      options: () => ({ items: [{ id: 'a' }], selected: [], getFrame: () => start, onChange }),
      surface: () => surfaceOf(null),
      setState: () => undefined,
    });
    const canvas = document.body.appendChild(elementWith({ keydown: keyDown }));
    expect(press(fieldIn(canvas), 'a', { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
    press(canvas, 'a', { ctrlKey: true });
    expect(onChange).toHaveBeenCalledWith(['a']);
  });
});

describe('another document', () => {
  const acceptSignalsOfThisWindow = (view: Window) => {
    const addEventListener = view.addEventListener.bind(view);
    view.addEventListener = (
      type: string,
      listener: EventListenerOrEventListenerObject,
      options: AddEventListenerOptions | boolean = {}
    ) => {
      const { signal, ...others } = typeof options === 'boolean' ? { capture: options } : options;
      addEventListener(type, listener, others);
      signal?.addEventListener('abort', () => view.removeEventListener(type, listener, others));
    };
  };
  const documentInside = () => {
    const iframe = document.body.appendChild(document.createElement('iframe'));
    acceptSignalsOfThisWindow(iframe.contentWindow as Window);
    return iframe.contentDocument as Document;
  };
  const placeIn = (owner: Document, element: HTMLElement) => {
    element.tabIndex = 0;
    return owner.body.appendChild(owner.adoptNode(element));
  };

  it('drags a frame, focuses it and hears Escape', async () => {
    const owner = documentInside();
    const box = placeIn(owner, owner.createElement('div'));
    const { frame, onTransaction } = frameIn(box);
    pointer(box, 'down', 0, 0);
    expect(owner.activeElement).toBe(box);
    pointer(owner.body, 'move', 30, 0);
    await nextFrame();
    expect(frame().x).toBe(40);
    key(box, 'Escape');
    expect(frame()).toEqual(start);
    expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'cancel']);
    key(box, 'ArrowRight');
    key(box, 'ArrowRight', { type: 'keyup' });
    expect(phasesOf(onTransaction).slice(3)).toEqual(['start', 'update', 'end']);
  });

  it('sorts with the pointer and with the keyboard', async () => {
    const owner = documentInside();
    let lists: SortableList<Item>[] = [{ id: 'list', items: [{ id: 'a' }, { id: 'b' }] }];
    const orderOf = () => lists.flatMap(({ items }) => items.map(({ id }) => id)).join('');
    const controller = createSortableController<Item>({
      options: () => ({
        lists,
        getFrame: ({ id }) => ({ ...start, y: lists[0]?.items[0]?.id === id ? 0 : 60 }),
        onChange: next => {
          lists = next;
        },
      }),
      surface: () => surfaceOf(null),
      setState: () => undefined,
    });
    const item = placeIn(
      owner,
      elementWith({
        pointerdown: event => controller.pointerDown({ id: 'a' }, event),
        keydown: event => controller.keyDown({ id: 'a' }, event),
      })
    );
    item.setAttribute('data-frameable-sortable', 'a');
    pointer(item, 'down', 10, 10);
    pointer(item, 'move', 10, 80);
    await nextFrame();
    pointer(item, 'up', 10, 80);
    expect(orderOf()).toBe('ba');
    expect(owner.activeElement).toBe(item);

    key(item, 'Enter');
    key(item, 'ArrowUp');
    await nextFrame();
    key(item, 'Enter');
    expect(orderOf()).toBe('ab');
  });

  it('pans with Space', () => {
    const owner = documentInside();
    const canvas = placeIn(owner, elementWith({}));
    const onChange = vi.fn();
    const controller = createViewportController({
      options: () => ({ viewport: { zoom: 1, pan: { x: 0, y: 0 } }, onChange }),
      surface: () => surfaceOf(canvas),
      setState: () => undefined,
    });
    controller.connect();
    expect(key(canvas, ' ').defaultPrevented).toBe(true);
    pointer(canvas, 'down', 0, 0);
    pointer(canvas, 'move', 25, 0);
    pointer(canvas, 'up', 25, 0);
    expect(onChange).toHaveBeenCalledWith({ zoom: 1, pan: { x: 25, y: 0 } });
    controller.disconnect();
  });
});

describe('focus on press', () => {
  const svg = (name: string) => document.createElementNS('http://www.w3.org/2000/svg', name);

  it.each([
    ['an SVG element', '0', () => document.body.appendChild(svg('svg')).appendChild(svg('g'))],
    [
      'a frame that Tab skips',
      '-1',
      () => document.body.appendChild(document.createElement('div')),
    ],
  ])('focuses %s', (_, tabIndex, create) => {
    const other = document.body.appendChild(document.createElement('input'));
    other.focus();
    const element = create();
    element.setAttribute('tabindex', tabIndex);
    frameIn(element);
    pointer(element, 'down', 0, 0);
    expect(document.activeElement).toBe(element);
    pointer(element, 'up', 0, 0);
  });
});

describe('a frame that is a control', () => {
  it.each(['button', 'a'])('drags a %s from the icon inside it', name => {
    const host = document.body.appendChild(document.createElement(name));
    const icon = host.appendChild(document.createElement('i'));
    const { frame } = frameIn(host);
    dragBy(icon, 30);
    expect(frame().x).toBe(40);
  });

  it('does not drag from the text of an editable frame, and leaves it its keys', () => {
    const host = document.body.appendChild(document.createElement('div'));
    host.setAttribute('contenteditable', 'true');
    const paragraph = host.appendChild(document.createElement('p'));
    const { frame, onTransaction } = frameIn(host);
    dragBy(paragraph, 30);
    expect(frame()).toEqual(start);
    expect(key(host, 'ArrowRight').defaultPrevented).toBe(false);
    expect(key(host, 'Enter').defaultPrevented).toBe(false);
    expect(onTransaction).not.toHaveBeenCalled();
  });
});
