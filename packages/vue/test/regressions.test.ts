import { describe, expect, it } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
import { Surface, useDraw, useFrame } from '../src';
import type { Frame } from '../src';
import { attach, pointer } from './helpers';

const start: Frame = { x: 10, y: 10, width: 40, height: 40, rotation: 0 };

describe('a lost release', () => {
  it('does not leave the frame attached to the pointer when the handle unmounts', async () => {
    const frame = ref(start);
    const Box = defineComponent(() => {
      const box = useFrame({
        frame,
        onChange: next => {
          frame.value = next;
        },
      });
      return () =>
        h('div', { id: 'box', ...box.getDragProps() }, [
          box.isActive.value ? null : h('span', { id: 'handle', ...box.getHandleProps('e') }),
        ]);
    });
    const wrapper = attach(defineComponent(() => () => h(Surface, () => h(Box))));
    pointer(wrapper.get('#handle').element, 'down', 50, 30);
    pointer(document.body, 'move', 60, 30);
    await nextTick();
    expect(wrapper.find('#handle').exists()).toBe(false);
    pointer(document.body, 'up', 80, 30);
    await nextTick();
    expect(frame.value.width).toBe(70);
    expect(wrapper.find('#handle').exists()).toBe(true);
    wrapper.unmount();
  });
});

describe('useDraw', () => {
  it('passes interactiveSelector on', () => {
    const drawn: Frame[] = [];
    const wrapper = attach(
      defineComponent(() => {
        const draw = useDraw({ onDraw: frame => drawn.push(frame), interactiveSelector: '.tool' });
        return () => h('div', draw.getDrawProps(), [h('i', { class: 'tool' }), h('button')]);
      })
    );
    const drawFrom = (selector: string) => {
      const { element } = wrapper.get(selector);
      pointer(element, 'down', 0, 0);
      pointer(element, 'up', 50, 50);
    };
    drawFrom('.tool');
    expect(drawn).toHaveLength(0);
    drawFrom('button');
    expect(drawn).toHaveLength(1);
    wrapper.unmount();
  });
});
