import { defineComponent, h, mergeProps, nextTick, ref } from 'vue';
import { expect, it, vi } from 'vitest';
import { useDraw, useSelection } from '../src';
import type { Frame, UseDrawResult } from '../src';
import { attach, find, nextFrame, pointer, start } from './helpers';

const items = [{ id: 'a', frame: start }];

function setup() {
  const onDraw = vi.fn<(frame: Frame) => void>();
  const selected = ref<string[]>([]);
  const disabled = ref(false);
  let draw: UseDrawResult | undefined;
  const wrapper = attach(
    defineComponent(() => {
      const own = useDraw({ onDraw, disabled });
      const sel = useSelection({
        items,
        selected,
        getFrame: ({ frame }) => frame,
        onChange: ids => {
          selected.value = ids;
        },
      });
      draw = own;
      return () =>
        h('div', mergeProps(sel.getSurfaceProps(), own.getDrawProps()), [
          h('div', { 'data-testid': 'item', ...sel.getItemProps(items[0]!) }),
        ]);
    })
  );
  return {
    onDraw,
    selected,
    disabled,
    draw: draw as UseDrawResult,
    item: find(wrapper, 'item'),
  };
}

it('draws over the items without selecting them', async () => {
  const { draw, item, onDraw, selected } = setup();
  pointer(item, 'down', 10, 10);
  pointer(item, 'move', 40, 60);
  await nextFrame();
  const frame = { x: 10, y: 10, width: 30, height: 50, rotation: 0 };
  expect(draw.frame.value).toEqual(frame);
  expect(draw.isActive.value).toBe(true);
  pointer(item, 'up', 40, 60);
  expect(onDraw).toHaveBeenCalledExactlyOnceWith(frame);
  expect(draw.frame.value).toBeNull();
  expect(draw.isActive.value).toBe(false);
  expect(draw.guides.value).toEqual([]);
  expect(selected.value).toEqual([]);
});

it('leaves the press to the selection and drops a live drawing when disabled', async () => {
  const { draw, item, onDraw, selected, disabled } = setup();
  pointer(item, 'down', 10, 10);
  pointer(item, 'move', 40, 60);
  await nextFrame();
  disabled.value = true;
  await nextTick();
  expect(draw.frame.value).toBeNull();
  pointer(item, 'up', 40, 60);
  expect(onDraw).not.toHaveBeenCalled();
  pointer(item, 'down', 10, 10);
  expect(selected.value).toEqual(['a']);
});
