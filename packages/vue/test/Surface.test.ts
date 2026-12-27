import { mount } from '@vue/test-utils';
import { defineComponent, h, nextTick, ref, shallowRef } from 'vue';
import { describe, expect, it, vi } from 'vitest';
import { Surface, screenToSurface, useFrame, useSurface, useViewport } from '../src';
import { identity } from 'frameable-core/internal';
import type { Frame, SurfaceHandle, SurfaceProps, Viewport } from '../src';
import { attach, find, nextFrame, pointer, start } from './helpers';

function placeAt(surface: SurfaceHandle, offset: { left: number; top: number }) {
  const element = surface.element() as HTMLElement;
  element.getBoundingClientRect = () => ({ ...offset, width: 0, height: 0 }) as DOMRect;
}

function setup(initialViewport: Viewport = {}) {
  const viewport = ref(initialViewport);
  const frame = ref(start);
  const surface = shallowRef<SurfaceHandle | null>(null);
  const Box = defineComponent(() => {
    const { getDragProps } = useFrame({
      frame,
      onChange: next => {
        frame.value = next;
      },
    });
    return () => h('div', { 'data-testid': 'box', ...getDragProps() });
  });
  const wrapper = attach(
    defineComponent(
      () => () =>
        h('div', { 'data-testid': 'scroller' }, [
          h(Surface, { ref: surface, viewport: viewport.value }, () => h(Box)),
        ])
    )
  );
  const offset = { left: 0, top: 0 };
  const handle = surface.value as SurfaceHandle;
  placeAt(handle, offset);
  return { wrapper, viewport, frame, handle, offset, box: find(wrapper, 'box') };
}

describe('Surface', () => {
  it('renders a positioned div that keeps its own attributes and listeners', () => {
    const onClick = vi.fn();
    const wrapper = mount(Surface, {
      props: { viewport: { zoom: 2 } },
      attrs: { class: 'canvas', style: { height: '10px' }, onClick },
      slots: { default: () => 'content' },
    });
    const element = wrapper.element as HTMLElement;
    expect(element.tagName).toBe('DIV');
    expect(element.className).toBe('canvas');
    expect(element.style.position).toBe('relative');
    expect(element.style.height).toBe('10px');
    expect(element.textContent).toBe('content');
    element.click();
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('lets a style replace the default position', () => {
    const wrapper = mount(Surface, { attrs: { style: { position: 'absolute' } } });
    expect((wrapper.element as HTMLElement).style.position).toBe('absolute');
  });

  it('exposes a handle that measures zoom, pan and position', () => {
    const { handle, offset } = setup({ zoom: 2, pan: { x: 10, y: 0 } });
    offset.left = 100;
    expect(screenToSurface({ x: 130, y: 40 }, handle.getMatrix())).toEqual({ x: 10, y: 20 });
  });

  it('resolves drags in surface units', () => {
    const { frame, box } = setup({ zoom: 2 });
    pointer(box, 'down', 0, 0);
    pointer(box, 'up', 60, 0);
    expect(frame.value.x).toBe(40);
  });
});

describe('Surface changes during a drag', () => {
  async function drag() {
    const harness = setup();
    pointer(harness.box, 'down', 0, 0);
    pointer(harness.box, 'move', 30, 0);
    await nextFrame();
    expect(harness.frame.value.x).toBe(40);
    return harness;
  }

  it('follows a scrolling ancestor', async () => {
    const { wrapper, offset, frame } = await drag();
    offset.left = -50;
    find(wrapper, 'scroller').dispatchEvent(new Event('scroll'));
    await nextFrame();
    expect(frame.value.x).toBe(90);
  });

  it.each<[string, Viewport, number]>([
    ['pan', { pan: { x: -50, y: 0 } }, 90],
    ['zoom', { zoom: 2 }, 25],
  ])('follows a new %s', async (_, next, x) => {
    const { viewport, frame } = await drag();
    viewport.value = next;
    await nextTick();
    await nextFrame();
    expect(frame.value.x).toBe(x);
  });

  it('follows a viewport that is mutated in place', async () => {
    const { viewport, frame } = await drag();
    viewport.value.zoom = 2;
    await nextTick();
    await nextFrame();
    expect(frame.value.x).toBe(25);
  });

  it('measures after the DOM was updated', async () => {
    const zoom = ref(1);
    const surface = shallowRef<SurfaceHandle | null>(null);
    const widths: string[] = [];
    attach(
      defineComponent(
        () => () =>
          h(
            Surface,
            { ref: surface, viewport: { zoom: zoom.value }, style: { width: `${zoom.value}px` } },
            () => null
          )
      )
    );
    const handle = surface.value as SurfaceHandle;
    handle.subscribe(() => widths.push(handle.element()?.style.width ?? ''));
    zoom.value = 3;
    await nextTick();
    expect(widths).toEqual(['3px']);
  });

  it('measures again when the app invalidates it', async () => {
    const { handle, offset, frame } = await drag();
    offset.left = -20;
    handle.invalidate();
    await nextFrame();
    expect(frame.value.x).toBe(60);
  });
});

describe('useSurface', () => {
  it('returns the closest Surface', () => {
    const surface = shallowRef<SurfaceHandle | null>(null);
    const seen: (HTMLElement | null)[] = [];
    const Probe = defineComponent(() => {
      const closest = useSurface();
      return () => h('button', { onClick: () => seen.push(closest.element()) });
    });
    const wrapper = attach(
      defineComponent(() => () => h(Surface, { ref: surface }, () => h(Probe)))
    );
    wrapper.get('button').element.click();
    expect(seen).toEqual([surface.value?.element()]);
  });

  it('falls back to screen coordinates, without a warning outside a component', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(useSurface().getMatrix()).toEqual(identity);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('can be given to a composable that is called above it', () => {
    const frame = ref<Frame>(start);
    const wrapper = attach(
      defineComponent(() => {
        const surface = shallowRef<SurfaceHandle | null>(null);
        const { getDragProps } = useFrame({
          frame,
          surface,
          onChange: next => {
            frame.value = next;
          },
        });
        return () =>
          h(Surface, { ref: surface, viewport: { zoom: 4 } }, () =>
            h('div', { 'data-testid': 'box', ...getDragProps() })
          );
      })
    );
    pointer(find(wrapper, 'box'), 'down', 0, 0);
    pointer(find(wrapper, 'box'), 'up', 40, 0);
    expect(frame.value.x).toBe(20);
  });
});

it('scrolls at the edges unless autoScroll is false', async () => {
  const surface = ref<SurfaceHandle | null>(null);
  const autoScroll = ref<SurfaceProps['autoScroll']>();
  attach(defineComponent(() => () => h(Surface, { ref: surface, autoScroll: autoScroll.value })));
  expect(surface.value?.autoScrolls?.()).toBe(true);
  autoScroll.value = false;
  await nextTick();
  expect(surface.value?.autoScrolls?.()).toBe(false);
  autoScroll.value = { margin: 20 };
  await nextTick();
  expect(surface.value?.autoScrolls?.()).toEqual({ margin: 20 });
});

it('keeps a frame of a nested surface under the pointer while the outer one pans', async () => {
  const viewport = ref<Viewport>({});
  const frame = ref(start);
  const inner = shallowRef<SurfaceHandle | null>(null);
  const Layer = defineComponent(() => {
    const { getDragProps } = useFrame({
      frame,
      onChange: next => {
        frame.value = next;
      },
    });
    return () => h('div', { 'data-testid': 'layer', ...getDragProps() });
  });
  const wrapper = attach(
    defineComponent(() => {
      const outer = shallowRef<SurfaceHandle | null>(null);
      useViewport({
        viewport,
        surface: outer,
        onChange: next => {
          viewport.value = next;
        },
      });
      return () =>
        h(Surface, { ref: outer, viewport: viewport.value, 'data-testid': 'outer' }, () =>
          h(Surface, { ref: inner }, () => h(Layer))
        );
    })
  );
  await nextTick();
  const canvas = find(wrapper, 'outer');
  canvas.getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: 400, bottom: 400, width: 400, height: 400 }) as DOMRect;
  const element = inner.value?.element() as HTMLElement;
  element.getBoundingClientRect = () =>
    ({ left: 50 + (viewport.value.pan?.x ?? 0), top: 50, width: 0, height: 0 }) as DOMRect;
  const layer = find(wrapper, 'layer');
  pointer(layer, 'down', 200, 200);
  pointer(layer, 'move', 210, 200);
  await nextFrame();
  expect(frame.value.x).toBe(start.x + 10);
  const wheel = new WheelEvent('wheel', { deltaX: 40, bubbles: true, cancelable: true });
  canvas.dispatchEvent(wheel);
  await nextTick();
  await nextFrame();
  expect(frame.value.x).toBe(start.x + 50);
  pointer(layer, 'up', 210, 200);
});
