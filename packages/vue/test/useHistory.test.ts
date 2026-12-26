import { mount } from '@vue/test-utils';
import { defineComponent, h, mergeProps, ref } from 'vue';
import { beforeEach, expect, it } from 'vitest';
import { snapToFrames, useFrame, useHistory, usePinch } from '../src';
import type { Frame, UseHistoryResult } from '../src';
import { find, key, mockPointerCapture, nextFrame, pointer, start } from './helpers';

beforeEach(() => {
  mockPointerCapture();
});

function setup(isMutated = false) {
  const items = ref([{ id: 'a', frame: start }]);
  let history!: UseHistoryResult;
  const wrapper = mount(
    defineComponent(() => {
      history = useHistory({
        value: () => (isMutated ? items.value.map(item => ({ ...item })) : items.value),
        onChange: next => {
          items.value = next;
        },
      });
      const options = {
        frame: () => items.value[0]!.frame,
        onChange: (frame: Frame) => {
          if (isMutated) items.value[0]!.frame = frame;
          else items.value = [{ id: 'a', frame }];
        },
        onTransaction: history.onTransaction,
      };
      const box = useFrame(options);
      const pinch = usePinch({ ...options, snap: snapToFrames([{ ...start, x: 300 }]) });
      return () =>
        h('div', pinch.getPinchProps(), [
          h('div', {
            'data-testid': 'box',
            ...mergeProps(box.getDragProps(), box.getKeyboardProps()),
          }),
          h('output', { 'data-testid': 'guides' }, pinch.guides.value.length),
        ]);
    })
  );
  return { history, items, wrapper, box: find(wrapper, 'box') };
}

it.each([false, true])(
  'undoes and redoes a drag and a key, mutated in place: %s',
  async isMutated => {
    const { history, items, box } = setup(isMutated);
    await nextFrame();
    const x = () => items.value[0]?.frame.x;
    pointer(box, 'down', 0, 0);
    pointer(box, 'move', 20, 0);
    pointer(box, 'up', 20, 0);
    key(box, 'ArrowRight');
    key(window, 'ArrowRight', { type: 'keyup' });
    expect(x()).toBe(31);
    history.undo();
    expect(x()).toBe(30);
    history.undo();
    expect(x()).toBe(10);
    expect([history.canUndo.value, history.canRedo.value]).toEqual([false, true]);
    history.redo();
    history.redo();
    expect(x()).toBe(31);
  }
);

it('undoes a drag that became a pinch in one step, and shows its guides', async () => {
  const { history, items, wrapper, box } = setup();
  await nextFrame();
  const finger = (pointerId: number) => ({
    pointerId,
    pointerType: 'touch',
    isPrimary: pointerId === 1,
  });
  pointer(box, 'down', 10, 35, finger(1));
  pointer(box, 'move', 40, 35, finger(1));
  await nextFrame();
  pointer(box, 'down', 140, 35, finger(2));
  pointer(box, 'move', 298, 35, finger(2));
  await nextFrame();
  expect(find(wrapper, 'guides').textContent).not.toBe('0');
  pointer(box, 'up', 298, 35, finger(2));
  expect(items.value[0]?.frame.width).toBeGreaterThan(200);
  history.undo();
  expect(items.value[0]?.frame).toEqual(start);
  expect(history.canUndo.value).toBe(false);
});
