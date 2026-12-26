import { beforeEach, describe, expect, it, vi } from 'vitest';
import { KeepAlive, defineComponent, h, mergeProps, nextTick, reactive, ref } from 'vue';
import type { PropType } from 'vue';
import {
  Surface,
  Transformer,
  useFrame,
  useGroup,
  useSelection,
  useSortable,
  useViewport,
  useWarp,
} from '../src';
import type { AnyTransaction, Frame, PanState, SortableList, SurfaceHandle, Warp } from '../src';
import { attach, find, key, mockPointerCapture, nextFrame, pointer, start } from './helpers';

beforeEach(() => {
  mockPointerCapture();
});

const phases = (spy: { mock: { calls: AnyTransaction[][] } }) =>
  spy.mock.calls.map(([transaction]) => transaction?.phase);

describe('Transformer', () => {
  it('stays empty when its frame is removed during a drag', async () => {
    const frame = ref<Frame | null>(start);
    const onTransaction = vi.fn<(transaction: AnyTransaction) => void>();
    const wrapper = attach(
      defineComponent(
        () => () =>
          h(Transformer, {
            frame: frame.value,
            'onUpdate:frame': next => {
              frame.value = next;
            },
            onTransaction,
          })
      )
    );
    const box = wrapper.get('.frameable-transformer').element;
    pointer(box, 'down', 0, 0);
    pointer(box, 'move', 40, 0);
    await nextFrame();
    frame.value = null;
    await nextTick();
    expect(frame.value).toBeNull();
    expect(wrapper.find('.frameable-transformer').exists()).toBe(false);
    expect(phases(onTransaction)).toEqual(['start', 'update', 'cancel']);
    wrapper.unmount();
  });

  it('tells every listener about a copy and still ends the drag', () => {
    const listeners = [vi.fn(), vi.fn()];
    const onTransaction = vi.fn<(transaction: AnyTransaction) => void>();
    const wrapper = attach(
      defineComponent(
        () => () => h(Transformer, { frame: start, onDuplicate: listeners, onTransaction })
      )
    );
    const box = wrapper.get('.frameable-transformer').element;
    pointer(box, 'down', 0, 0, { altKey: true });
    pointer(box, 'up', 40, 0, { altKey: true });
    for (const listener of listeners) expect(listener).toHaveBeenCalledOnce();
    expect(phases(onTransaction)).toEqual(['start', 'end']);
    wrapper.unmount();
  });
});

describe('values changed in place', () => {
  it('moves a corner by the drag and puts it back with Escape', async () => {
    const warp = reactive<Warp>({ nw: { x: 0.1, y: 0 } });
    const wrapper = attach(
      defineComponent(() => {
        const { getCornerProps } = useWarp({
          frame: start,
          warp,
          onChange: next => {
            Object.assign(warp.nw ?? {}, next.nw);
          },
        });
        return () => h('i', { 'data-testid': 'nw', ...getCornerProps('nw') });
      })
    );
    const corner = find(wrapper, 'nw');
    pointer(corner, 'down', 0, 0);
    for (const x of [10, 20]) {
      pointer(corner, 'move', x, 0);
      await nextFrame();
    }
    expect(warp.nw?.x).toBeCloseTo(0.3);
    key(corner, 'Escape');
    expect(warp.nw?.x).toBeCloseTo(0.1);
    wrapper.unmount();
  });

  it('keeps the point that an animated zoom goes around', async () => {
    const viewport = reactive({ zoom: 1, pan: { x: 0, y: 0 } });
    const surface = ref<SurfaceHandle | null>(null);
    let zoomTo: ReturnType<typeof useViewport>['zoomTo'] | undefined;
    const wrapper = attach(
      defineComponent(() => {
        ({ zoomTo } = useViewport({
          viewport,
          surface,
          onChange: ({ zoom, pan }) => {
            viewport.zoom = zoom;
            Object.assign(viewport.pan, pan);
          },
        }));
        return () => h(Surface, { ref: surface, viewport });
      })
    );
    await nextFrame();
    zoomTo?.(3, { x: 100, y: 0 }, { duration: 60 });
    const anchors: number[] = [];
    while (viewport.zoom < 3) {
      await nextFrame();
      anchors.push((100 - viewport.pan.x) / viewport.zoom);
    }
    expect(anchors.filter(anchor => Math.abs(anchor - 100) > 1e-6)).toEqual([]);
    wrapper.unmount();
  });
});

it('returns the lists that a sort leaves alone as they were', async () => {
  type Item = { id: string };
  const lists = ref<SortableList<Item>[]>([
    { id: 'one', items: [{ id: 'a' }, { id: 'b' }] },
    { id: 'two', items: [{ id: 'c' }], frame: { ...start, x: 900 } },
  ]);
  const untouched = lists.value[1];
  const wrapper = attach(
    defineComponent(() => {
      const { getItemProps } = useSortable<Item>({
        lists,
        getFrame: ({ id }) => ({ ...start, y: id === 'a' ? 0 : 60 }),
        onChange: next => {
          lists.value = next;
        },
      });
      return () => h('div', { 'data-testid': 'a', ...getItemProps({ id: 'a' }) });
    })
  );
  const item = find(wrapper, 'a');
  pointer(item, 'down', 20, 10);
  pointer(item, 'up', 20, 80);
  expect(lists.value[0]?.items.map(({ id }) => id)).toEqual(['b', 'a']);
  expect(lists.value[1]).toBe(untouched);
  wrapper.unmount();
});

it('lets go of the keyboard while its canvas is kept alive but hidden', async () => {
  const visible = ref(true);
  const states: PanState[] = [];
  const Canvas = defineComponent(() => {
    const surface = ref<SurfaceHandle | null>(null);
    const { panState } = useViewport({
      viewport: { zoom: 1 },
      onChange: () => undefined,
      surface,
    });
    return () => {
      states.push(panState.value);
      return h(Surface, { ref: surface, id: 'canvas' });
    };
  });
  const wrapper = attach(
    defineComponent(() => () => h(KeepAlive, () => (visible.value ? h(Canvas) : null)))
  );
  const pressSpace = async () => {
    key(document.body, ' ');
    await nextTick();
    key(document.body, ' ', { type: 'keyup' });
    await nextTick();
  };
  await nextFrame();
  await pressSpace();
  expect(states).toContain('ready');
  visible.value = false;
  await nextTick();
  states.length = 0;
  await pressSpace();
  expect(states).toEqual([]);
  visible.value = true;
  await nextTick();
  await pressSpace();
  expect(states).toContain('ready');
  wrapper.unmount();
});

describe('a value that comes through props', () => {
  type Item = { id: string; frame: Frame };
  const items = (): Item[] => [
    { id: 'a', frame: start },
    { id: 'b', frame: { ...start, x: 200 } },
  ];

  it('adds up two changes made in one handler', async () => {
    const frame = ref(start);
    let transform: ReturnType<typeof useFrame>['transform'] | undefined;
    const Box = defineComponent({
      props: { frame: { type: Object as PropType<Frame>, required: true } },
      emits: ['change'],
      setup(props, { emit }) {
        ({ transform } = useFrame({
          frame: () => props.frame,
          onChange: next => emit('change', next),
        }));
        return () => null;
      },
    });
    const wrapper = attach(
      defineComponent(
        () => () =>
          h(Box, {
            frame: frame.value,
            onChange: (next: Frame) => {
              frame.value = next;
            },
          })
      )
    );
    transform?.({ x: 100 });
    transform?.({ y: 200 });
    await nextTick();
    expect(frame.value).toEqual({ ...start, x: 100, y: 200 });
    wrapper.unmount();
  });

  it('adds up two arrangements of a group', async () => {
    const list = ref(items());
    let arrange: ReturnType<typeof useGroup>['arrange'] | undefined;
    const Group = defineComponent({
      props: { items: { type: Array as PropType<Item[]>, required: true } },
      emits: ['change'],
      setup(props, { emit }) {
        ({ arrange } = useGroup({
          items: () => props.items,
          getFrame: item => item.frame,
          onChange: updates => emit('change', updates),
        }));
        return () => null;
      },
    });
    const wrapper = attach(
      defineComponent(
        () => () =>
          h(Group, {
            items: list.value,
            onChange: (updates: Item[]) => {
              list.value = updates;
            },
          })
      )
    );
    arrange?.(frames => frames.map(frame => ({ ...frame, x: 5 })));
    arrange?.(frames => frames.map(frame => ({ ...frame, y: 7 })));
    await nextTick();
    expect(list.value.map(({ frame }) => [frame.x, frame.y])).toEqual([
      [5, 7],
      [5, 7],
    ]);
    wrapper.unmount();
  });

  it('cancels a group drag when a second finger changes the selection', async () => {
    const list = ref([...items(), { id: 'c', frame: { ...start, x: 400 } }]);
    const selected = ref(['a', 'b']);
    const onTransaction = vi.fn<(transaction: AnyTransaction) => void>();
    const wrapper = attach(
      defineComponent(() => {
        const { getItemProps } = useSelection({
          items: list,
          selected,
          getFrame: item => item.frame,
          onChange: next => {
            selected.value = next;
          },
        });
        const group = useGroup({
          items: () => list.value.filter(({ id }) => selected.value.includes(id)),
          getFrame: item => item.frame,
          onTransaction,
          onChange: updates => {
            list.value = list.value.map(item => ({
              ...item,
              ...updates.find(({ id }) => id === item.id),
            }));
          },
        });
        return () =>
          list.value.map(item =>
            h('div', {
              'data-testid': item.id,
              ...mergeProps(getItemProps(item), group.getDragProps()),
            })
          );
      })
    );
    await nextFrame();
    const finger = (pointerId: number) => ({
      pointerId,
      pointerType: 'touch',
      isPrimary: pointerId === 1,
    });
    pointer(find(wrapper, 'a'), 'down', 0, 0, finger(1));
    pointer(find(wrapper, 'a'), 'move', 30, 0, finger(1));
    await nextFrame();
    pointer(find(wrapper, 'c'), 'down', 0, 0, finger(2));
    await nextTick();
    expect(selected.value).toEqual(['c']);
    expect(phases(onTransaction)).toEqual(['start', 'update', 'cancel']);
    wrapper.unmount();
  });
});

it('skips an interaction that a listener before the props prevents', async () => {
  const onChange = vi.fn();
  const wrapper = attach(
    defineComponent(() => {
      const { getDragProps } = useFrame({ frame: start, onChange });
      const veto = { onPointerdown: (event: Event) => event.preventDefault() };
      return () => h('div', { 'data-testid': 'box', ...mergeProps(veto, getDragProps()) });
    })
  );
  await nextFrame();
  const box = find(wrapper, 'box');
  pointer(box, 'down', 0, 0);
  pointer(box, 'up', 40, 0);
  expect(onChange).not.toHaveBeenCalled();
  wrapper.unmount();
});
