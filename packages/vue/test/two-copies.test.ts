import { defineComponent, h, ref } from 'vue';
import { expect, it, vi } from 'vitest';
import * as first from '../src';
import type { SurfaceHandle } from '../src';
import { attach, find, pointer, start } from './helpers';

it('works with a Surface from another copy of the package', async () => {
  vi.resetModules();
  const second: typeof first = await import('../src');
  expect(second.Surface).not.toBe(first.Surface);
  const frame = ref(start);
  let around: SurfaceHandle | undefined;
  const Layer = defineComponent(() => {
    around = second.useSurface();
    const box = second.useFrame({
      frame,
      onChange: next => {
        frame.value = next;
      },
    });
    return () => h('div', { 'data-testid': 'layer', ...box.getDragProps() });
  });
  const wrapper = attach(
    defineComponent(() => () => h(first.Surface, { viewport: { zoom: 2 } }, () => h(Layer)))
  );
  expect(around?.element()).toBe(wrapper.element);
  const layer = find(wrapper, 'layer');
  pointer(layer, 'down', 0, 0);
  pointer(layer, 'up', 40, 0);
  expect(frame.value.x).toBe(start.x + 20);
});
