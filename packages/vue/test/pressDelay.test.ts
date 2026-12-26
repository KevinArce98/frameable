import { defineComponent, h, nextTick, ref } from 'vue';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Transformer, arrangeFrames, useFrame, useGroup, useSortable } from '../src';
import type { Frame } from '../src';
import { attach, find, mockPointerCapture, pointer, start } from './helpers';

const DELAY = 250;
const finger = { pointerType: 'touch', isPrimary: true, buttons: 1 };

beforeEach(() => {
  mockPointerCapture();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});

afterEach(() => {
  vi.useRealTimers();
});

function drag(element: Element, waits: boolean) {
  pointer(element, 'down', 0, 0, finger);
  if (waits) vi.advanceTimersByTime(DELAY);
  pointer(element, 'move', 30, 0, finger);
  pointer(element, 'up', 30, 0, finger);
}

it('waits for a hold, with a reactive delay', async () => {
  const frame = ref<Frame>(start);
  const pressDelay = ref(DELAY);
  const wrapper = attach(
    defineComponent(() => {
      const box = useFrame({
        frame,
        pressDelay,
        onChange: next => {
          frame.value = next;
        },
      });
      return () =>
        h('div', { 'data-testid': 'box', ...box.getDragProps() }, [
          h('span', { 'data-testid': 'handle', ...box.getHandleProps('e') }),
        ]);
    })
  );
  const box = find(wrapper, 'box');
  expect(box.style.touchAction).toBe('');
  expect(box.style.userSelect).toBe('none');
  expect(find(wrapper, 'handle').style.touchAction).toBe('none');
  drag(box, false);
  vi.advanceTimersByTime(DELAY);
  expect(frame.value).toEqual(start);
  drag(box, true);
  expect(frame.value.x).toBe(start.x + 30);
  pressDelay.value = 0;
  await nextTick();
  expect(box.style.touchAction).toBe('none');
  drag(box, false);
  expect(frame.value.x).toBe(start.x + 60);
});

it('works in groups, transformers and sortable lists', async () => {
  const moved = { group: 0, transformer: 0 };
  const items = ref(['a', 'b', 'c'].map(id => ({ id })));
  const frames = arrangeFrames([1, 2, 3].map(() => ({ width: 100, height: 20 })));
  const wrapper = attach(
    defineComponent(() => {
      const group = useGroup({
        items: [{ id: 'one', frame: start }],
        getFrame: item => item.frame,
        onChange: ([update]) => {
          moved.group = update?.frame.x ?? 0;
        },
        pressDelay: DELAY,
      });
      const list = useSortable<{ id: string }>({
        lists: () => [{ id: 'list', items: items.value }],
        getFrame: item => frames[items.value.findIndex(({ id }) => id === item.id)] ?? start,
        onChange: ([next]) => {
          if (next) items.value = [...next.items];
        },
        pressDelay: DELAY,
      });
      return () => [
        h('div', { 'data-testid': 'group', ...group.getDragProps() }),
        h(Transformer, {
          'data-testid': 'transformer',
          frame: start,
          pressDelay: DELAY,
          'onUpdate:frame': ({ x }: Frame) => {
            moved.transformer = x;
          },
        }),
        items.value.map(item =>
          h('div', { key: item.id, 'data-testid': item.id, ...list.getItemProps(item) })
        ),
      ];
    })
  );
  for (const name of ['group', 'transformer'] as const) {
    const element = find(wrapper, name);
    expect(element.style.touchAction).toBe('');
    drag(element, false);
    expect(moved[name]).toBe(0);
    drag(element, true);
    expect(moved[name]).toBe(start.x + 30);
  }
  const card = find(wrapper, 'a');
  pointer(card, 'down', 50, 10, finger);
  vi.advanceTimersByTime(DELAY);
  pointer(card, 'move', 50, 60, finger);
  pointer(card, 'up', 50, 60, finger);
  expect(items.value.map(({ id }) => id).join('')).toBe('bca');
  await nextTick();
});
