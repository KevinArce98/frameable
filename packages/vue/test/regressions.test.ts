import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h, mergeProps, nextTick, ref } from 'vue';
import {
  Surface,
  Transformer,
  useDraw,
  useFrame,
  useGroup,
  useHistory,
  usePinch,
  useSelection,
} from '../src';
import type { Frame } from '../src';
import { attach, nextFrame, pointer } from './helpers';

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

  it('ends a move whose handlers are gone, so undo is free again', async () => {
    const frame = ref(start);
    const draggable = ref(true);
    const setFrame = (next: Frame) => {
      frame.value = next;
    };
    const { canUndo, undo, onTransaction } = useHistory({ value: frame, onChange: setFrame });
    const wrapper = attach(
      defineComponent(
        () => () =>
          h(Transformer, {
            frame: frame.value,
            draggable: draggable.value,
            'onUpdate:frame': setFrame,
            onTransaction,
          })
      )
    );
    const box = wrapper.get('.frameable-transformer').element;
    pointer(box, 'down', 0, 0);
    pointer(box, 'move', 30, 0);
    await nextFrame();
    draggable.value = false;
    await nextTick();
    pointer(box, 'up', 50, 0);
    expect(frame.value.x).toBe(60);
    expect(canUndo.value).toBe(true);
    undo();
    expect(frame.value).toEqual(start);
    wrapper.unmount();
  });
});

describe('a third finger', () => {
  it('does not change the selection while two of them pinch the group', async () => {
    const items = ref([
      { id: 'a', frame: start },
      { id: 'b', frame: { ...start, x: 200 } },
    ]);
    const onChange = vi.fn<(selected: string[]) => void>();
    const wrapper = attach(
      defineComponent(() => {
        const group = useGroup({
          items,
          getFrame: item => item.frame,
          onChange: updates => {
            items.value = items.value.map((item, index) => ({ ...item, ...updates[index] }));
          },
        });
        const { getSurfaceProps } = useSelection({
          items,
          selected: ['a', 'b'],
          getFrame: item => item.frame,
          onChange,
        });
        const { getPinchProps } = usePinch(group.getPinchOptions());
        return () =>
          h('div', mergeProps(getSurfaceProps(), getPinchProps()), [
            h(Transformer, group.getTransformerProps()),
          ]);
      })
    );
    await nextFrame();
    const box = wrapper.get('.frameable-transformer').element;
    const finger = (pointerId: number) => ({
      pointerId,
      pointerType: 'touch',
      isPrimary: pointerId === 1,
    });
    pointer(box, 'down', 20, 20, finger(1));
    pointer(box, 'down', 120, 20, finger(2));
    pointer(box, 'move', 160, 20, finger(2));
    await nextFrame();
    pointer(box, 'down', 30, 20, finger(3));
    pointer(box, 'up', 30, 20, finger(3));
    await new Promise(resolve => setTimeout(resolve));
    expect(items.value[0]?.frame.width).toBeGreaterThan(start.width);
    expect(onChange).not.toHaveBeenCalled();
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
