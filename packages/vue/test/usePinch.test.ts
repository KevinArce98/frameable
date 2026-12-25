import { computed, defineComponent, h, nextTick, ref } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  Surface,
  groupBounds,
  useAnnouncer,
  useFrame,
  useGroup,
  usePinch,
  useSelection,
} from '../src';
import type {
  Constraints,
  Frame,
  GroupTransaction,
  Transaction,
  UseGroupResult,
  UsePinchOptions,
  UsePinchResult,
} from '../src';
import { attach, find, key, mockPointerCapture, nextFrame, phasesOf, pointer } from './helpers';

const square: Frame = { x: 100, y: 100, width: 100, height: 100, rotation: 0 };

const finger = (pointerId: number): PointerEventInit => ({
  pointerId,
  pointerType: 'touch',
  isPrimary: pointerId === 1,
});

function expectClose(actual: Frame | null | undefined, expected: Frame) {
  for (const name of ['x', 'y', 'width', 'height', 'rotation'] as const)
    expect(actual?.[name]).toBeCloseTo(expected[name], 6);
}

let capture: ReturnType<typeof mockPointerCapture>;

beforeEach(() => {
  capture = mockPointerCapture();
});

describe('usePinch', () => {
  function setup(
    options: Partial<Pick<UsePinchOptions, 'constraints' | 'disabled'>> = {},
    zoom = 1
  ) {
    const frame = ref(square);
    const onDrag = vi.fn<(transaction: Transaction) => void>();
    const onPinch = vi.fn<(transaction: Transaction) => void>();
    let pinch: UsePinchResult | undefined;
    const Box = defineComponent(() => {
      const onChange = (next: Frame) => {
        frame.value = next;
      };
      const drag = useFrame({ frame, onChange, onTransaction: onDrag });
      const result = usePinch({
        ...options,
        frame,
        onChange,
        onTransaction: onPinch,
        controller: drag,
      });
      pinch = result;
      return () =>
        h('div', { 'data-testid': 'area', ...result.getPinchProps() }, [
          h('div', { 'data-testid': 'box', ...drag.getDragProps() }),
        ]);
    });
    const wrapper = attach(
      defineComponent(() => () => h(Surface, { viewport: { zoom } }, () => h(Box)))
    );
    return {
      wrapper,
      frame,
      onDrag,
      onPinch,
      pinch: pinch as UsePinchResult,
      box: find(wrapper, 'box'),
    };
  }

  function spread(box: Element) {
    pointer(box, 'down', 100, 150, finger(1));
    pointer(box, 'down', 200, 150, finger(2));
    pointer(box, 'move', 50, 150, finger(1));
    pointer(box, 'move', 250, 150, finger(2));
  }

  it('scales around the fingers and captures both', async () => {
    const { box, frame, pinch, onPinch } = setup();
    spread(box);
    expect(capture.setPointerCapture.mock.calls.slice(-2)).toEqual([[1], [2]]);
    await nextFrame();
    expect(pinch.isActive.value).toBe(true);
    expectClose(frame.value, { x: 50, y: 50, width: 200, height: 200, rotation: 0 });
    pointer(box, 'up', 250, 150, finger(2));
    expect(pinch.isActive.value).toBe(false);
    expect(phasesOf(onPinch)).toEqual(['start', 'update', 'end']);
  });

  it('works in surface units', async () => {
    const { box, frame } = setup({}, 2);
    pointer(box, 'down', 200, 300, finger(1));
    pointer(box, 'down', 400, 300, finger(2));
    pointer(box, 'up', 500, 300, finger(2));
    expectClose(frame.value, { x: 100, y: 75, width: 150, height: 150, rotation: 0 });
  });

  it('takes over a drag and restores the frame of before it with Escape', async () => {
    const { box, frame, onDrag, onPinch } = setup();
    pointer(box, 'down', 100, 150, finger(1));
    pointer(box, 'move', 130, 150, finger(1));
    await nextFrame();
    pointer(box, 'down', 230, 150, finger(2));
    expect(phasesOf(onDrag)).toEqual(['start', 'update', 'cancel']);
    expect(frame.value.x).toBe(130);
    expect(onPinch.mock.lastCall?.[0]).toMatchObject({ phase: 'start', initial: square });
    pointer(box, 'move', 160, 150, finger(1));
    await nextFrame();
    expect(onDrag).toHaveBeenCalledTimes(3);
    key(window, 'Escape');
    expect(frame.value).toEqual(square);
    expect(phasesOf(onPinch)).toEqual(['start', 'update', 'cancel']);
  });

  it('ignores the mouse', () => {
    const { box, onPinch } = setup();
    pointer(box, 'down', 0, 0, { pointerId: 1, pointerType: 'mouse' });
    pointer(box, 'down', 50, 0, finger(2));
    expect(onPinch).not.toHaveBeenCalled();
  });

  it('cancels when it is disabled and when it unmounts', async () => {
    const disabled = ref(false);
    const { box, frame, onPinch, wrapper } = setup({ disabled });
    spread(box);
    await nextFrame();
    disabled.value = true;
    await nextTick();
    expect(frame.value).toEqual(square);
    expect(phasesOf(onPinch).at(-1)).toBe('cancel');
    pointer(box, 'up', 50, 150, finger(1));
    pointer(box, 'up', 250, 150, finger(2));
    disabled.value = false;
    await nextTick();
    spread(box);
    await nextFrame();
    wrapper.unmount();
    expect(frame.value).toEqual(square);
    expect(phasesOf(onPinch).slice(-3)).toEqual(['start', 'update', 'cancel']);
  });

  it.each(['disabled', 'without operations'])(
    'remembers a finger that landed while %s',
    async why => {
      const blocked = ref(true);
      const { box, frame, onPinch } = setup({
        disabled: () => why === 'disabled' && blocked.value,
        constraints: (): Constraints => (blocked.value ? { operations: [] } : {}),
      });
      pointer(box, 'down', 0, 0, finger(1));
      pointer(box, 'move', 100, 150, finger(1));
      blocked.value = false;
      await nextTick();
      pointer(box, 'down', 200, 150, finger(2));
      expect(phasesOf(onPinch)).toEqual(['start']);
      pointer(box, 'up', 300, 150, finger(2));
      expect(frame.value.width).toBeCloseTo(200, 6);
    }
  );

  it.each(['up', 'cancel'] as const)(
    'forgets a finger that got a pointer%s while disabled',
    async type => {
      const disabled = ref(true);
      const { box, onPinch } = setup({ disabled });
      pointer(box, 'down', 100, 150, finger(1));
      pointer(box, type, 100, 150, finger(1));
      disabled.value = false;
      await nextTick();
      pointer(box, 'down', 200, 150, finger(2));
      expect(onPinch).not.toHaveBeenCalled();
    }
  );
});

describe('usePinch with the options of a group', () => {
  type Item = { id: string; frame: Frame };

  const initial: Item[] = [
    { id: 'a', frame: { x: 100, y: 100, width: 40, height: 40, rotation: 0 } },
    { id: 'b', frame: { x: 160, y: 160, width: 40, height: 40, rotation: 20 } },
    { id: 'c', frame: { x: 400, y: 400, width: 40, height: 40, rotation: 0 } },
  ];
  const framesOf = (items: readonly Item[]) => items.map(({ frame }) => frame);
  const pairBounds = groupBounds(framesOf(initial.slice(0, 2))) as Frame;

  function setup(initialSelected = ['a', 'b'], constraints: Constraints = {}) {
    const items = ref(initial);
    const selected = ref(initialSelected);
    const ownConstraints = ref(constraints);
    const onTransaction = vi.fn<(transaction: GroupTransaction) => void>();
    let group: UseGroupResult | undefined;
    const wrapper = attach(
      defineComponent(() => {
        const getFrame = (item: Item) => item.frame;
        const announcer = useAnnouncer();
        const selection = useSelection({
          items,
          selected,
          getFrame,
          onChange: ids => {
            selected.value = ids;
          },
        });
        const result = useGroup({
          items: computed(() => items.value.filter(({ id }) => selected.value.includes(id))),
          getFrame,
          constraints: ownConstraints,
          onTransaction: transaction => {
            announcer.onTransaction(transaction);
            onTransaction(transaction);
          },
          onChange: updates => {
            items.value = items.value.map(item => updates.find(({ id }) => id === item.id) ?? item);
          },
        });
        group = result;
        const pinch = usePinch({ ...result.getPinchOptions(), controller: [result, selection] });
        return () =>
          h('div', pinch.getPinchProps(), [
            h(
              'div',
              selection.getSurfaceProps(),
              items.value.map(({ id }) =>
                h('div', { key: id, ...selection.getItemProps(id) }, [
                  h('i', { 'data-testid': id, ...result.getDragProps() }),
                ])
              )
            ),
            h('div', { 'data-testid': 'region', ...announcer.getLiveRegionProps() }),
          ]);
      })
    );
    return {
      wrapper,
      items,
      selected,
      ownConstraints,
      onTransaction,
      group: group as UseGroupResult,
      element: (id: string) => find(wrapper, id),
      phases: () => onTransaction.mock.calls.map(([{ kind, phase }]) => `${kind} ${phase}`),
    };
  }

  async function dragThenPinch() {
    const harness = setup();
    const grip = harness.element('a');
    pointer(grip, 'down', 100, 150, finger(1));
    for (const x of [113.7, 121.3, 130]) {
      pointer(grip, 'move', x, 150, finger(1));
      await nextFrame();
    }
    pointer(grip, 'down', 230, 150, finger(2));
    return { ...harness, grip };
  }

  it('scales the members and keeps the turned outline afterwards', async () => {
    const { element, items, group, phases } = setup();
    const grip = element('a');
    pointer(grip, 'down', 100, 150, finger(1));
    pointer(grip, 'down', 200, 150, finger(2));
    pointer(grip, 'move', 150, 50, finger(1));
    pointer(grip, 'move', 150, 250, finger(2));
    await nextFrame();
    expect(group.frame.value).toMatchObject({ width: pairBounds.width * 2 });
    const live = group.frame.value as Frame;
    expect(live.rotation).toBeCloseTo(90, 6);
    expect(items.value[0]?.frame.width).toBeCloseTo(80, 6);
    pointer(grip, 'up', 150, 250, finger(2));
    expectClose(group.frame.value, live);
    expect(phases().slice(-3)).toEqual(['pinch start', 'pinch update', 'pinch end']);
    expect(items.value[2]).toEqual(initial[2]);
  });

  it('continues a group drag from the members of before it', async () => {
    const { grip, items, onTransaction, phases } = await dragThenPinch();
    expect(phases().slice(-2)).toEqual(['move cancel', 'pinch start']);
    expect(items.value[0]?.frame.x).toBeCloseTo(130, 6);
    const start = onTransaction.mock.lastCall?.[0];
    expect(start?.initial).toEqual(pairBounds);
    expect(start?.members.map(member => member.initial)).toEqual(framesOf(initial.slice(0, 2)));
    pointer(grip, 'move', 80, 150, finger(1));
    pointer(grip, 'move', 280, 150, finger(2));
    await nextFrame();
    expectClose(items.value[0]?.frame, { x: 80, y: 50, width: 80, height: 80, rotation: 0 });
    pointer(grip, 'up', 280, 150, finger(2));
    const end = onTransaction.mock.lastCall?.[0];
    expect(end?.phase).toBe('end');
    expect(end?.members.map(member => member.initial)).toEqual(framesOf(initial.slice(0, 2)));
  });

  it('never renders the frames of before the drag at the handoff', async () => {
    const { grip, items } = await dragThenPinch();
    await nextTick();
    expect(items.value[0]?.frame.x).toBeCloseTo(130, 6);
    pointer(grip, 'move', 131, 150, finger(1));
    await nextFrame();
    expect(items.value[0]?.frame.x).toBeGreaterThan(129);
  });

  it('restores the members of before the drag exactly with Escape', async () => {
    const { grip, items, group } = await dragThenPinch();
    pointer(grip, 'move', 283.3, 171.7, finger(2));
    await nextFrame();
    key(window, 'Escape');
    expect(framesOf(items.value)).toEqual(framesOf(initial));
    expect(group.frame.value).toEqual(pairBounds);
  });

  it('cancels when the members change', async () => {
    const { element, items, selected, phases, group } = setup();
    const grip = element('a');
    pointer(grip, 'down', 100, 150, finger(1));
    pointer(grip, 'down', 200, 150, finger(2));
    pointer(grip, 'move', 250, 150, finger(2));
    await nextFrame();
    expect(items.value[0]?.frame.width).toBeGreaterThan(40);
    selected.value = ['a'];
    await nextTick();
    expect(phases().at(-1)).toBe('pinch cancel');
    expect(framesOf(items.value)).toEqual(framesOf(initial));
    expect(group.getPinchOptions().disabled.value).toBe(false);
  });

  it('pinches with a first finger that selected the item it landed on', async () => {
    const { element, items, selected, group, phases } = setup([]);
    expect(group.getPinchOptions().disabled.value).toBe(true);
    const grip = element('c');
    pointer(grip, 'down', 410, 420, finger(1));
    expect(selected.value).toEqual(['c']);
    await nextTick();
    pointer(grip, 'down', 430, 420, finger(2));
    pointer(grip, 'up', 450, 420, finger(2));
    expect(phases()).toContain('pinch start');
    expect(items.value[2]?.frame.width).toBeCloseTo(80, 6);
  });

  it('follows the constraints of the group', () => {
    const { element, ownConstraints, group } = setup(['a', 'b'], { maxWidth: 150 });
    ownConstraints.value = { maxWidth: 120 };
    const grip = element('a');
    pointer(grip, 'down', 100, 150, finger(1));
    pointer(grip, 'down', 200, 150, finger(2));
    pointer(grip, 'up', 400, 150, finger(2));
    expect(group.frame.value?.width).toBeCloseTo(120, 6);
  });

  it('announces nothing at the handoff and "Canceled" for a real cancel', async () => {
    const { element } = await dragThenPinch();
    await nextTick();
    expect(element('region').textContent).toBe('');
    key(window, 'Escape');
    await nextTick();
    expect(element('region').textContent).toBe('Canceled');
  });
});
