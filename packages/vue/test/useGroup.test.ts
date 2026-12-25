import { computed, defineComponent, h, nextTick, reactive, ref } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { alignFrames, center, useGroup } from '../src';
import type { Frame, GroupTransaction, UseGroupOptions, UseGroupResult } from '../src';
import { attach, find, key, mockPointerCapture, nextFrame, phasesOf, pointer } from './helpers';

type Item = { id: string; frame: Frame };

const initial: Item[] = [
  { id: 'a', frame: { x: 0, y: 0, width: 100, height: 50, rotation: 0 } },
  { id: 'b', frame: { x: 200, y: 100, width: 60, height: 80, rotation: 0 } },
];

type GroupOptions = Partial<
  Pick<UseGroupOptions<Item>, 'nonUniformScale' | 'disabled' | 'onDuplicate'>
>;

function setup(start = initial, options: GroupOptions = {}) {
  const items = ref(start);
  const ids = ref(start.map(({ id }) => id));
  const onTransaction = vi.fn<(transaction: GroupTransaction) => void>();
  let result: UseGroupResult | undefined;
  const wrapper = attach(
    defineComponent(() => {
      const group = useGroup({
        ...options,
        items: computed(() => items.value.filter(({ id }) => ids.value.includes(id))),
        getFrame: item => item.frame,
        onTransaction,
        onChange: updates => {
          items.value = items.value.map(item => updates.find(({ id }) => id === item.id) ?? item);
        },
      });
      result = group;
      return () =>
        h('div', { 'data-testid': 'root', ...group.getKeyboardProps() }, [
          h('div', { 'data-testid': 'drag', ...group.getDragProps() }),
        ]);
    })
  );
  return {
    wrapper,
    items,
    ids,
    onTransaction,
    group: result as UseGroupResult,
    root: find(wrapper, 'root'),
    drag: find(wrapper, 'drag'),
    xs: () => items.value.map(({ frame }) => frame.x),
  };
}

const rotate = (root: Element) => key(root, ']', { ctrlKey: true, shiftKey: true });

beforeEach(() => {
  mockPointerCapture();
});

describe('useGroup', () => {
  it('follows the bounding frame of its items', () => {
    const { group, ids } = setup();
    expect(group.frame.value).toEqual({ x: 0, y: 0, width: 260, height: 180, rotation: 0 });
    ids.value = ['b'];
    expect(group.frame.value).toEqual(initial[1]?.frame);
    ids.value = [];
    expect(group.frame.value).toBeNull();
  });

  it('moves every member and reports them', () => {
    const { drag, xs, onTransaction } = setup();
    pointer(drag, 'down', 0, 0);
    pointer(drag, 'up', 30, 0);
    expect(xs()).toEqual([30, 230]);
    expect(phasesOf(onTransaction)).toEqual(['start', 'end']);
    const members = onTransaction.mock.lastCall?.[0].members;
    expect(members?.map(({ id, initial: before, frame }) => [id, before.x, frame.x])).toEqual([
      ['a', 0, 30],
      ['b', 200, 230],
    ]);
  });

  it('does not write members on a click', () => {
    const { drag, items } = setup();
    const before = items.value;
    pointer(drag, 'down', 5, 5);
    pointer(drag, 'up', 5, 5);
    expect(items.value).toBe(before);
  });

  it('keeps its rotation until the items change elsewhere', () => {
    const { group, root, items } = setup();
    const pivot = center(group.frame.value as Frame);
    for (let step = 0; step < 3; step += 1) rotate(root);
    key(root, ']', { type: 'keyup' });
    expect(group.frame.value?.rotation).toBeCloseTo(45, 6);
    expect(center(group.frame.value as Frame).x).toBeCloseTo(pivot.x, 6);
    items.value = [
      ...items.value.slice(0, 1),
      { id: 'b', frame: { x: 0, y: 0, width: 10, height: 10, rotation: 0 } },
    ];
    expect(group.frame.value?.rotation).toBe(0);
  });

  it('keeps one transaction in Enter mode and restores with Escape', () => {
    const { root, xs, onTransaction } = setup();
    key(root, 'Enter');
    key(root, 'ArrowRight');
    key(root, 'ArrowRight', { shiftKey: true });
    expect(xs()).toEqual([11, 211]);
    key(root, 'Escape');
    expect(xs()).toEqual([0, 200]);
    expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'update', 'cancel']);
  });

  it('locks the ratio of turned members unless it may approximate', () => {
    const turned = initial.map((item, index) => ({
      ...item,
      frame: { ...item.frame, rotation: index * 20 },
    }));
    const nonUniformScale = ref<'lock' | 'approximate'>('lock');
    const { group, root } = setup(turned, { nonUniformScale });
    const ratio = () => {
      const { width, height } = group.frame.value as Frame;
      return width / height;
    };
    const before = ratio();
    key(root, 'ArrowRight', { altKey: true });
    expect(ratio()).toBeCloseTo(before, 6);
    nonUniformScale.value = 'approximate';
    key(root, 'ArrowRight', { altKey: true });
    expect(ratio()).not.toBeCloseTo(before, 3);
  });

  it('restores items whose frames are mutated in place', async () => {
    const items = reactive(initial.map(({ id, frame }) => ({ id, frame: { ...frame } })));
    const wrapper = attach(
      defineComponent(() => {
        const { getDragProps } = useGroup({
          items,
          getFrame: item => item.frame,
          onChange: updates => {
            for (const { id, frame } of updates)
              Object.assign(items.find(item => item.id === id)?.frame ?? {}, frame);
          },
        });
        return () => h('div', { 'data-testid': 'drag', ...getDragProps() });
      })
    );
    const drag = find(wrapper, 'drag');
    pointer(drag, 'down', 0, 0);
    for (const x of [10, 20, 30]) {
      pointer(drag, 'move', x, 0);
      await nextFrame();
      expect(items.map(({ frame }) => frame.x)).toEqual([x, 200 + x]);
    }
    key(window, 'Escape');
    expect(items).toEqual(initial);
  });
});

describe('useGroup interrupted', () => {
  it.each<[string, (harness: ReturnType<typeof setup> & { disabled: { value: boolean } }) => void]>(
    [
      ['it unmounts', ({ wrapper }) => wrapper.unmount()],
      ['it becomes disabled', ({ disabled }) => (disabled.value = true)],
      ['its members change', ({ ids }) => (ids.value = ['a'])],
      ['its members are emptied', ({ ids }) => (ids.value = [])],
    ]
  )('cancels exactly once when %s', async (_, interrupt) => {
    const disabled = ref(false);
    const harness = setup(initial, { disabled });
    pointer(harness.drag, 'down', 0, 0);
    pointer(harness.drag, 'move', 30, 0);
    await nextFrame();
    expect(harness.xs()).toEqual([30, 230]);
    interrupt({ ...harness, disabled });
    await nextTick();
    expect(harness.xs()).toEqual([0, 200]);
    expect(phasesOf(harness.onTransaction)).toEqual(['start', 'update', 'cancel']);
  });

  it('keeps a drag that starts in the same tick as the selection', async () => {
    const { drag, ids, xs, onTransaction } = setup();
    ids.value = ['b'];
    pointer(drag, 'down', 0, 0);
    await nextTick();
    pointer(drag, 'up', 30, 0);
    expect(xs()).toEqual([0, 230]);
    expect(phasesOf(onTransaction)).toEqual(['start', 'end']);
  });
});

describe('useGroup beyond dragging', () => {
  it('arranges and transforms its items, unless it is disabled', () => {
    const { group, items, xs, onTransaction } = setup();
    group.arrange(frames => alignFrames(frames, 'left'));
    expect(xs()).toEqual([0, 0]);
    expect(onTransaction.mock.lastCall?.[0]).toMatchObject({
      phase: 'end',
      source: 'programmatic',
      members: [{ id: 'a' }, { id: 'b' }],
    });
    group.transform({ x: 20 });
    expect(xs()).toEqual([20, 20]);
    expect(items.value).toHaveLength(2);
    const locked = setup(initial, { disabled: true });
    locked.group.arrange(frames => alignFrames(frames, 'left'));
    locked.group.transform({ x: 20 });
    expect(locked.items.value).toEqual(initial);
  });

  it('reports a duplicate with the frames of its items', () => {
    const onDuplicate = vi.fn<(transaction: GroupTransaction) => void>();
    const { drag } = setup(initial, { onDuplicate });
    pointer(drag, 'down', 0, 0, { altKey: true });
    pointer(drag, 'up', 30, 0, { altKey: true });
    const members = onDuplicate.mock.lastCall?.[0].members;
    expect(members?.map(({ id, initial: { x }, frame }) => [id, x, frame.x])).toEqual([
      ['a', 0, 30],
      ['b', 200, 230],
    ]);
  });
});
