import type { mount } from '@vue/test-utils';
import { defineComponent, h, nextTick, ref } from 'vue';
import { describe, expect, it, vi } from 'vitest';
import { Transformer, handleCursor, snapToFrames, useGroup } from '../src';
import type { Constraints, Frame, Guide, Operation, Transaction, TransformerProps } from '../src';
import { attach, key, nextFrame, phasesOf, pointer, start } from './helpers';

function setup(props: TransformerProps = {}, attrs: Record<string, unknown> = {}) {
  const frame = ref<Frame | null>(start);
  const wrapper = attach(
    defineComponent(
      () => () =>
        h(
          Transformer,
          {
            frame: frame.value,
            'onUpdate:frame': next => {
              frame.value = next;
            },
            ...props,
            ...attrs,
          },
          () => h('b', 'label')
        )
    )
  );
  return { wrapper, frame, ...parts(wrapper) };
}

function parts(wrapper: ReturnType<typeof mount>) {
  const all = (selector: string) =>
    wrapper.findAll<HTMLElement>(selector).map(({ element }) => element);
  return {
    root: () => all('.frameable-transformer')[0] as HTMLElement,
    handle: (name: string) => all(`.frameable-handle--${name}`)[0] as HTMLElement,
    handles: () => all('.frameable-handle').map(({ dataset }) => dataset['frameableHandle']),
    rotate: () => all('.frameable-rotate')[0],
  };
}

describe('Transformer', () => {
  it('renders the frame, eight handles, a rotate handle and its slot by default', () => {
    const { wrapper, root, handles, rotate } = setup();
    expect(root().style).toMatchObject({ left: '10px', width: '100px', touchAction: 'none' });
    expect(root().dataset['frameable']).toBe('move');
    expect(handles()).toHaveLength(8);
    expect(rotate()).toBeDefined();
    expect(wrapper.get('b').text()).toBe('label');
  });

  it('renders nothing for a null frame and comes back', async () => {
    const { frame, root } = setup();
    frame.value = null;
    await nextTick();
    expect(root()).toBeUndefined();
    frame.value = start;
    await nextTick();
    expect(root()).toBeDefined();
  });

  it('works with v-model:frame', async () => {
    const { frame, root, handle } = setup();
    pointer(handle('e'), 'down', 110, 35);
    pointer(handle('e'), 'up', 140, 35);
    expect(frame.value).toEqual({ ...start, width: 130 });
    await nextTick();
    expect(root().style.width).toBe('130px');
    key(root(), 'ArrowRight');
    expect(frame.value?.x).toBe(11);
  });

  it('merges class, style and other attributes into the root', () => {
    const { root } = setup({ zoom: 2.5 }, { class: 'mine', style: { zIndex: 3 }, id: 'box' });
    expect(root().className).toBe('frameable-transformer mine');
    expect(root().id).toBe('box');
    expect(root().style.zIndex).toBe('3');
    expect(root().style.getPropertyValue('--frameable-zoom')).toBe('2.5');
  });

  it('lets pointers through the body when it is not draggable', () => {
    const { frame, root } = setup({ draggable: false });
    pointer(root(), 'down', 0, 0);
    pointer(root(), 'up', 30, 0);
    expect(root().dataset['frameable']).toBeUndefined();
    expect(root().style.pointerEvents).toBe('none');
    expect(frame.value).toEqual(start);
  });

  it('passes its options through', () => {
    const { root, frame, handles, rotate } = setup({
      handles: ['e', 'w'],
      rotate: false,
      label: 'Card',
      dragThreshold: 50,
      interactiveSelector: 'b',
      modifiers: false,
    });
    expect(handles()).toEqual(['e', 'w']);
    expect(rotate()).toBeUndefined();
    expect(root().getAttribute('aria-label')).toBe('Card');
    pointer(root(), 'down', 0, 0);
    pointer(root(), 'up', 40, 0);
    expect(frame.value).toEqual(start);
    key(root(), 'ArrowRight', { shiftKey: true });
    expect(frame.value?.x).toBe(11);
  });

  it('keeps the default interactive elements', () => {
    const wrapper = attach(
      defineComponent(() => () => h(Transformer, { frame: start }, () => h('input')))
    );
    const press = pointer(wrapper.get('input').element, 'down', 0, 0);
    expect(press.defaultPrevented).toBe(false);
  });

  it('turns the handle cursors with the frame', () => {
    const { handle } = setup({ frame: { ...start, rotation: 45 } });
    expect(handle('n').style.getPropertyValue('--frameable-cursor')).toBe(handleCursor('n', 45));
    expect(handle('n').style.pointerEvents).toBe('auto');
  });

  it('emits transactions, also when it unmounts during a drag', async () => {
    const onTransaction = vi.fn<(transaction: Transaction) => void>();
    const { frame, root, wrapper } = setup({ onTransaction });
    pointer(root(), 'down', 0, 0);
    pointer(root(), 'move', 30, 0);
    await nextFrame();
    expect(root().dataset['frameableActive']).toBe('');
    expect(frame.value?.x).toBe(40);
    wrapper.unmount();
    expect(frame.value).toEqual(start);
    expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'cancel']);
  });

  it('keeps what a held key did when it unmounts', () => {
    const onTransaction = vi.fn<(transaction: Transaction) => void>();
    const { frame, root, wrapper } = setup({ onTransaction });
    key(root(), 'ArrowRight');
    wrapper.unmount();
    expect(frame.value?.x).toBe(start.x + 1);
    expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'end']);
  });

  it('emits guides while snapping, clears them on unmount and is quiet otherwise', async () => {
    const onGuidesChange = vi.fn<(guides: Guide[]) => void>();
    const snap = snapToFrames([{ x: 200, y: 10, width: 50, height: 50, rotation: 0 }]);
    const { handle, wrapper } = setup({ snap, onGuidesChange });
    pointer(handle('e'), 'down', 110, 35);
    pointer(handle('e'), 'move', 150, 35);
    await nextFrame();
    expect(onGuidesChange).not.toHaveBeenCalled();
    pointer(handle('e'), 'move', 198, 35);
    await nextFrame();
    expect(onGuidesChange.mock.lastCall?.[0].length).toBeGreaterThan(0);
    wrapper.unmount();
    expect(onGuidesChange).toHaveBeenLastCalledWith([]);
    expect(onGuidesChange).toHaveBeenCalledTimes(2);
  });

  const cases: { operations: Operation[]; handles: number; rotate: boolean; move: boolean }[] = [
    { operations: ['move'], handles: 0, rotate: false, move: true },
    { operations: ['resize'], handles: 8, rotate: false, move: false },
    { operations: ['rotate'], handles: 0, rotate: true, move: false },
    { operations: [], handles: 0, rotate: false, move: false },
  ];

  const Grouped = defineComponent({
    props: { constraints: { type: Object, required: true } },
    setup(props) {
      const group = useGroup({
        items: [{ id: 'a', frame: start }],
        getFrame: item => item.frame,
        onChange: () => undefined,
        constraints: () => props.constraints as Constraints,
      });
      return () => h(Transformer, group.getTransformerProps());
    },
  });

  describe.each([
    ['standalone', (constraints: Constraints) => h(Transformer, { frame: start, constraints })],
    ['grouped', (constraints: Constraints) => h(Grouped, { constraints })],
  ])('%s', (_, element) => {
    it.each(cases)('offers only $operations', ({ operations, handles, rotate, move }) => {
      const rendered = parts(attach(defineComponent(() => () => element({ operations }))));
      expect(rendered.handles()).toHaveLength(handles);
      expect(rendered.rotate() !== undefined).toBe(rotate);
      expect(rendered.root().dataset['frameable']).toBe(move ? 'move' : undefined);
    });
  });
});

it('passes keyboard steps on and reports a duplicate only to a listener', () => {
  const onDuplicate = vi.fn<(transaction: Transaction) => void>();
  const onTransaction = vi.fn<(transaction: Transaction) => void>();
  const copying = setup({ keyboardSteps: { distance: 5 }, onDuplicate });
  key(copying.root(), 'ArrowRight');
  expect(copying.frame.value?.x).toBe(15);
  pointer(copying.root(), 'down', 0, 0, { altKey: true });
  pointer(copying.root(), 'up', 30, 0, { altKey: true });
  expect(onDuplicate).toHaveBeenCalledOnce();
  const plain = setup({ onTransaction });
  pointer(plain.root(), 'down', 0, 0, { altKey: true });
  pointer(plain.root(), 'up', 30, 0, { altKey: true });
  expect(onTransaction.mock.lastCall?.[0]).not.toHaveProperty('duplicate');
});

it('leaves what it contains usable while it is disabled', () => {
  const wrapper = attach(() => h(Transformer, { frame: start, disabled: true }));
  const root = wrapper.element as HTMLElement;
  expect(root.style.pointerEvents).toBe('');
  expect(root.querySelectorAll('.frameable-handle')).toHaveLength(0);
});
