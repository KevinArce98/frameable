import { computed, defineComponent, effectScope, h, nextTick, ref, shallowRef } from 'vue';
import { describe, expect, it, vi } from 'vitest';
import { Surface, useFrame, useViewport } from '../src';
import type {
  Frame,
  SurfaceHandle,
  UseViewportOptions,
  UseViewportResult,
  Viewport,
  WheelMode,
} from '../src';
import { attach, fakeFrames, find, key, passFrames, pointer, start } from './helpers';

async function setup(options: Partial<UseViewportOptions> = {}) {
  const viewport = ref<Viewport>({});
  const frame = ref<Frame>(start);
  const isShown = ref(true);
  const view = shallowRef<UseViewportResult>();
  const wrapper = attach(
    defineComponent(() => {
      const surface = ref<SurfaceHandle | null>(null);
      view.value = useViewport({
        viewport,
        onChange: next => {
          viewport.value = next;
        },
        surface,
        ...options,
      });
      const layer = useFrame({
        frame,
        onChange: next => {
          frame.value = next;
        },
        surface,
      });
      return () =>
        isShown.value
          ? h(Surface, { ref: surface, viewport: viewport.value, 'data-testid': 'surface' }, () =>
              h('div', { 'data-testid': 'layer', ...layer.getDragProps() })
            )
          : null;
    })
  );
  await nextTick();
  const panState = computed(() => view.value?.panState.value);
  return { wrapper, viewport, frame, isShown, panState, view: view.value as UseViewportResult };
}

function wheel(target: Element, init: WheelEventInit): boolean {
  const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

describe('useViewport', () => {
  it('pans and zooms with the wheel', async () => {
    const { wrapper, viewport } = await setup();
    const surface = find(wrapper, 'surface');
    expect(wheel(surface, { deltaX: 5, deltaY: 20 })).toBe(true);
    wheel(surface, { deltaY: 10 });
    expect(viewport.value).toEqual({ zoom: 1, pan: { x: -5, y: -30 } });
    await nextTick();
    wheel(surface, { deltaY: -10, metaKey: true });
    expect(viewport.value.zoom).toBeCloseTo(Math.exp(0.1));
    wrapper.unmount();
    expect(wheel(surface, { deltaY: 10 })).toBe(false);
  });

  it('drags the canvas instead of the frame while space is held', async () => {
    const { wrapper, viewport, frame, panState } = await setup();
    const layer = find(wrapper, 'layer');
    key(document.body, ' ');
    expect(panState.value).toBe('ready');
    pointer(layer, 'down', 0, 0);
    expect(panState.value).toBe('panning');
    pointer(layer, 'move', 30, 10);
    pointer(layer, 'up', 30, 10);
    key(document.body, ' ', { type: 'keyup' });
    expect(panState.value).toBe('idle');
    expect(viewport.value.pan).toEqual({ x: 30, y: 10 });
    expect(frame.value).toEqual(start);
  });

  it('cancels a pan when it is disabled', async () => {
    const disabled = ref(false);
    const { wrapper, viewport, panState } = await setup({ disabled });
    pointer(find(wrapper, 'surface'), 'down', 0, 0, { button: 1 });
    disabled.value = true;
    await nextTick();
    expect(panState.value).toBe('idle');
    expect(wheel(find(wrapper, 'surface'), { deltaY: 10 })).toBe(false);
    expect(viewport.value).toEqual({});
  });

  it('follows a surface that leaves and comes back', async () => {
    const { wrapper, viewport, isShown } = await setup();
    const old = find(wrapper, 'surface');
    isShown.value = false;
    await nextTick();
    expect(wheel(old, { deltaY: 10 })).toBe(false);
    isShown.value = true;
    await nextTick();
    expect(wheel(find(wrapper, 'surface'), { deltaY: 10 })).toBe(true);
    expect(viewport.value.pan).toEqual({ x: 0, y: -10 });
  });

  it('zooms and fits from code within reactive limits', async () => {
    const maxZoom = ref(3);
    const { wrapper, viewport, view } = await setup({ maxZoom });
    view.zoomTo(10);
    expect(viewport.value.zoom).toBe(3);
    maxZoom.value = 4;
    const surface = find(wrapper, 'surface');
    Object.defineProperty(surface, 'clientWidth', { value: 400 });
    Object.defineProperty(surface, 'clientHeight', { value: 400 });
    view.fit(start);
    expect(viewport.value).toEqual({ zoom: 4, pan: { x: -40, y: 60 } });
  });

  it('pans at the edge while a frame is dragged', async () => {
    fakeFrames();
    const { wrapper, viewport, frame } = await setup();
    find(wrapper, 'surface').getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 400, bottom: 400, width: 400, height: 400 }) as DOMRect;
    const layer = find(wrapper, 'layer');
    pointer(layer, 'down', 200, 200);
    pointer(layer, 'move', 399, 200);
    await passFrames(6);
    const pan = viewport.value.pan?.x ?? 0;
    expect(pan).toBeLessThan(-40);
    expect(frame.value.x).toBeCloseTo(start.x + 199 - pan);
    pointer(layer, 'up', 399, 200);
    await passFrames(3);
    expect(viewport.value.pan).toEqual({ x: pan, y: 0 });
    expect(frame.value).toMatchObject({ x: expect.closeTo(start.x + 199 - pan), y: start.y });
  });

  it('lets go when its scope stops', () => {
    const element = document.createElement('div');
    document.body.append(element);
    const surface: SurfaceHandle = {
      element: () => element,
      getMatrix: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
      invalidate: () => undefined,
      subscribe: () => () => undefined,
    };
    const onChange = vi.fn<UseViewportOptions['onChange']>();
    const scope = effectScope();
    scope.run(() => useViewport({ viewport: {}, onChange, surface }));
    expect(wheel(element, { deltaY: 10 })).toBe(true);
    scope.stop();
    expect(wheel(element, { deltaY: 10 })).toBe(false);
    expect(onChange).toHaveBeenCalledOnce();
  });
});

it('reads reactive bounds, shortcuts and touch, and animates', async () => {
  fakeFrames();
  const bounds = ref<Frame>({ x: 0, y: 0, width: 500, height: 500, rotation: 0 });
  const shortcuts = ref(true);
  const { wrapper, viewport, view } = await setup({ bounds, shortcuts });
  const surface = find(wrapper, 'surface');
  surface.getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: 400, bottom: 400, width: 400, height: 400 }) as DOMRect;
  Object.defineProperty(surface, 'clientWidth', { value: 400 });
  Object.defineProperty(surface, 'clientHeight', { value: 400 });
  wheel(surface, { deltaX: 900, deltaY: -10 });
  expect(viewport.value.pan).toEqual({ x: -100, y: 0 });
  bounds.value = { ...bounds.value, width: 600 };
  wheel(surface, { deltaX: 900 });
  expect(viewport.value.pan).toEqual({ x: -200, y: 0 });
  key(surface, '+', { ctrlKey: true });
  shortcuts.value = false;
  key(surface, '+', { ctrlKey: true });
  expect(viewport.value.zoom).toBe(1.25);
  view.zoomTo(2, undefined, { duration: 60 });
  expect(viewport.value.zoom).toBe(1.25);
  await passFrames(3);
  expect(viewport.value.zoom).toBeGreaterThan(1.25);
  expect(viewport.value.zoom).toBeLessThan(2);
  await passFrames(3);
  expect(viewport.value.zoom).toBe(2);
});

it('reads a reactive wheel mode and drag to pan, and reveals frames', async () => {
  const mode = ref<WheelMode>(false);
  const panOnDrag = ref(false);
  const { wrapper, viewport, frame, panState, view } = await setup({ wheel: mode, panOnDrag });
  const surface = find(wrapper, 'surface');
  expect(wheel(surface, { deltaY: 10 })).toBe(false);
  mode.value = 'zoom';
  expect(wheel(surface, { deltaY: -10 })).toBe(true);
  expect(viewport.value.zoom).toBeCloseTo(Math.exp(0.1));

  view.zoomTo(1);
  Object.defineProperty(surface, 'clientWidth', { value: 400 });
  Object.defineProperty(surface, 'clientHeight', { value: 400 });
  view.reveal({ ...start, x: 500 }, { padding: { right: 10 } });
  const { x, y } = viewport.value.pan ?? { x: 0, y: 0 };
  expect(x).toBeCloseTo(-210);

  expect(panState.value).toBe('idle');
  panOnDrag.value = true;
  expect(panState.value).toBe('ready');
  await nextTick();
  const layer = find(wrapper, 'layer');
  pointer(layer, 'down', 0, 0);
  pointer(layer, 'move', 30, 10);
  pointer(layer, 'up', 30, 10);
  expect(viewport.value.pan?.x).toBeCloseTo(x + 30);
  expect(viewport.value.pan?.y).toBeCloseTo(y + 10);
  expect(frame.value).toEqual(start);
});
