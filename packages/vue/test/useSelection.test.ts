import { computed, defineComponent, h, mergeProps, nextTick, reactive, ref } from 'vue';
import { describe, expect, it, vi } from 'vitest';
import { Transformer, useGroup, useSelection } from '../src';
import { translation } from 'frameable-core/internal';
import type {
  Frame,
  GroupTransaction,
  Matrix,
  SelectionTransaction,
  SurfaceHandle,
  UseSelectionOptions,
  UseSelectionResult,
  Viewport,
} from '../src';
import { attach, find, key, nextFrame, phasesOf, pointer } from './helpers';

type Item = { id: string; frame: Frame };

const items: Item[] = [
  { id: 'a', frame: { x: 10, y: 10, width: 40, height: 40, rotation: 0 } },
  { id: 'b', frame: { x: 100, y: 10, width: 40, height: 40, rotation: 0 } },
  { id: 'c', frame: { x: 10, y: 100, width: 40, height: 40, rotation: 0 } },
];

type BoardOptions = Partial<Omit<UseSelectionOptions<Item>, 'selected' | 'getFrame' | 'getId'>>;

function setup(
  initialSelected: string[] = [],
  { onChange, ...options }: BoardOptions = {},
  surfaceListeners: Record<string, unknown> = {}
) {
  const selected = ref(initialSelected);
  const onTransaction = vi.fn<(transaction: SelectionTransaction) => void>();
  let result: UseSelectionResult<Item> | undefined;
  const wrapper = attach(
    defineComponent(() => {
      const selection = useSelection({
        items,
        onTransaction,
        ...options,
        selected,
        onChange: ids => {
          selected.value = ids;
          onChange?.(ids);
        },
        getFrame: item => item.frame,
      });
      result = selection;
      return () =>
        h(
          'div',
          mergeProps(
            { 'data-testid': 'surface', ...surfaceListeners },
            selection.getSurfaceProps()
          ),
          [
            items.map(item =>
              h('div', {
                key: item.id,
                'data-testid': item.id,
                ...selection.getItemProps(item),
              })
            ),
            h('div', { 'data-testid': 'overlay', 'data-frameable': 'move' }),
            h('input', { 'data-testid': 'field' }),
            h('output', { 'data-testid': 'marquee' }, String(selection.marquee.value !== null)),
          ]
        );
    })
  );
  return {
    wrapper,
    selected,
    onTransaction,
    selection: result as UseSelectionResult<Item>,
    element: (id: string) => find(wrapper, id),
  };
}

function click(target: Element, x: number, y: number, init: PointerEventInit = {}) {
  pointer(target, 'down', x, y, init);
  pointer(target, 'up', x, y, init);
}

describe('useSelection item clicks', () => {
  it('selects on the press and marks the element', async () => {
    const { element, selected, selection } = setup();
    pointer(element('b'), 'down', 0, 0);
    expect(selected.value).toEqual(['b']);
    expect(selection.isSelected('b')).toBe(true);
    await nextTick();
    expect(element('b').hasAttribute('data-frameable-selected')).toBe(true);
    expect(element('a').hasAttribute('data-frameable-selected')).toBe(false);
  });

  it('toggles with Shift', () => {
    const { element, selected } = setup(['a']);
    pointer(element('b'), 'down', 0, 0, { shiftKey: true });
    expect(selected.value).toEqual(['a', 'b']);
    pointer(element('b'), 'up', 0, 0, { shiftKey: true });
    pointer(element('a'), 'down', 0, 0, { shiftKey: true });
    expect(selected.value).toEqual(['a', 'b']);
    pointer(element('a'), 'up', 0, 0, { shiftKey: true });
    expect(selected.value).toEqual(['b']);
  });

  it('collapses a multiple selection on release, not on a drag', () => {
    const { element, selected } = setup(['a', 'b']);
    pointer(element('a'), 'down', 20, 20);
    pointer(element('a'), 'move', 60, 20);
    pointer(element('a'), 'up', 60, 20);
    expect(selected.value).toEqual(['a', 'b']);
    pointer(element('a'), 'down', 20, 20);
    expect(selected.value).toEqual(['a', 'b']);
    pointer(element('a'), 'up', 20, 20);
    expect(selected.value).toEqual(['a']);
  });

  it('runs after the listeners of the same pointerup', () => {
    const calls: string[] = [];
    const { element } = setup(['a', 'b'], { onChange: () => calls.push('change') });
    element('a').addEventListener('pointerup', () => calls.push('up'));
    click(element('a'), 20, 20);
    expect(calls).toEqual(['up', 'change']);
  });

  it('still selects when a listener stops the pointerup', async () => {
    const { element, selected } = setup(['a', 'b']);
    element('a').addEventListener('pointerup', event => event.stopPropagation());
    click(element('a'), 20, 20);
    await new Promise<void>(resolve => {
      setTimeout(resolve);
    });
    expect(selected.value).toEqual(['a']);
  });

  it('forgets a press when it unmounts or is canceled', () => {
    const { element, selected, selection, wrapper } = setup(['a', 'b']);
    const member = element('a');
    pointer(member, 'down', 20, 20);
    selection.cancel();
    pointer(member, 'up', 20, 20);
    pointer(member, 'down', 20, 20);
    wrapper.unmount();
    pointer(window, 'up', 20, 20);
    expect(selected.value).toEqual(['a', 'b']);
  });

  it('clears the selection', () => {
    const { selected, selection } = setup(['a', 'b']);
    selection.clear();
    expect(selected.value).toEqual([]);
  });
});

describe('useSelection marquee', () => {
  it('selects what it touches and reports its lifecycle', async () => {
    const { element, selected, selection, onTransaction } = setup();
    const surface = element('surface');
    pointer(surface, 'down', 0, 0);
    pointer(surface, 'move', 120, 60);
    await nextFrame();
    expect(selection.marquee.value).toMatchObject({ x: 0, y: 0, width: 120, height: 60 });
    expect(element('marquee').textContent).toBe('true');
    pointer(surface, 'up', 120, 60);
    expect(selected.value).toEqual(['a', 'b']);
    expect(selection.marquee.value).toBeNull();
    expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'end']);
  });

  it('clears on a background click and ignores fields', () => {
    const { element, selected, onTransaction } = setup(['a']);
    pointer(element('field'), 'down', 0, 0);
    expect(onTransaction).not.toHaveBeenCalled();
    click(element('surface'), 300, 300);
    expect(selected.value).toEqual([]);
  });

  it('applies Shift without a pointer move', async () => {
    const { element, selected } = setup(['c']);
    pointer(element('surface'), 'down', 0, 0);
    pointer(element('surface'), 'move', 120, 60);
    await nextFrame();
    expect(selected.value).toEqual(['a', 'b']);
    key(window, 'Shift', { shiftKey: true });
    await nextFrame();
    expect([...selected.value].sort()).toEqual(['a', 'b', 'c']);
  });

  it('accepts refs for its mode and follows them', () => {
    const mode = ref<'intersect' | 'contain'>('contain');
    const { element, selected } = setup([], { mode });
    const sweep = () => {
      pointer(element('surface'), 'down', 0, 0);
      pointer(element('surface'), 'up', 120, 60);
    };
    sweep();
    expect(selected.value).toEqual(['a']);
    mode.value = 'intersect';
    sweep();
    expect(selected.value).toEqual(['a', 'b']);
  });

  it.each<[string, (harness: ReturnType<typeof setup> & { disabled: { value: boolean } }) => void]>(
    [
      ['Escape', () => key(window, 'Escape')],
      ['cancel()', ({ selection }) => selection.cancel()],
      ['disable', ({ disabled }) => (disabled.value = true)],
      ['unmount', ({ wrapper }) => wrapper.unmount()],
    ]
  )('restores the previous selection on %s', async (way, interrupt) => {
    const disabled = ref(false);
    const harness = setup(['c'], { disabled });
    pointer(harness.element('surface'), 'down', 0, 0);
    pointer(harness.element('surface'), 'move', 120, 60);
    await nextFrame();
    expect(harness.selected.value).toEqual(['a', 'b']);
    interrupt({ ...harness, disabled });
    await nextTick();
    expect(harness.selected.value).toEqual(['c']);
    if (way !== 'unmount') expect(harness.selection.marquee.value).toBeNull();
    expect(phasesOf(harness.onTransaction)).toEqual(['start', 'update', 'cancel']);
  });

  it('restores a reactive selection that is mutated in place', async () => {
    const selected = reactive(['c']);
    const wrapper = attach(
      defineComponent(() => {
        const { getSurfaceProps } = useSelection({
          items,
          selected,
          getFrame: item => item.frame,
          onChange: ids => selected.splice(0, selected.length, ...ids),
        });
        return () => h('div', getSurfaceProps());
      })
    );
    pointer(wrapper.element, 'down', 0, 0);
    pointer(wrapper.element, 'move', 120, 60);
    await nextFrame();
    expect(selected).toEqual(['a', 'b']);
    key(window, 'Escape');
    expect(selected).toEqual(['c']);
  });

  it('skips a press that an earlier listener prevented', () => {
    const { element, onTransaction } = setup(
      [],
      {},
      {
        onPointerdown: (event: PointerEvent) => event.preventDefault(),
      }
    );
    pointer(element('surface'), 'down', 0, 0);
    expect(onTransaction).not.toHaveBeenCalled();
  });
});

describe('useSelection while the layout changes', () => {
  it('follows its viewport getter', async () => {
    const zoom = ref(1);
    const viewport = (): Viewport => ({ zoom: zoom.value });
    const { element, selected } = setup([], { viewport });
    pointer(element('surface'), 'down', 0, 0);
    pointer(element('surface'), 'move', 60, 60);
    await nextFrame();
    expect(selected.value).toEqual(['a']);
    zoom.value = 0.5;
    await nextTick();
    await nextFrame();
    expect(selected.value).toEqual(['a', 'b', 'c']);
  });

  it('follows its own scroll', async () => {
    const { element, selected } = setup();
    const surface = element('surface');
    pointer(surface, 'down', 0, 0);
    pointer(surface, 'move', 60, 60);
    surface.scrollTop = 50;
    surface.dispatchEvent(new Event('scroll'));
    await nextFrame();
    expect(selected.value).toEqual(['a', 'c']);
  });

  it('measures and leaves the surface it is given', async () => {
    let matrix: Matrix = translation(0, 0);
    const listeners = new Set<() => void>();
    const surface: SurfaceHandle = {
      getMatrix: () => matrix,
      element: () => null,
      invalidate: () => listeners.forEach(listener => listener()),
      subscribe: listener => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
    const { element, selected } = setup([], { surface: () => surface });
    pointer(element('surface'), 'down', 0, 0);
    pointer(element('surface'), 'move', 60, 60);
    matrix = translation(0, -50);
    surface.invalidate();
    await nextFrame();
    expect(selected.value).toEqual(['a', 'c']);
    pointer(element('surface'), 'up', 60, 60);
    expect(listeners.size).toBe(0);
  });
});

describe('useSelection click through a move overlay', () => {
  it('selects the item under the pointer on release', () => {
    const { element, selected } = setup(['a', 'b']);
    pointer(element('overlay'), 'down', 120, 30);
    expect(selected.value).toEqual(['a', 'b']);
    pointer(element('overlay'), 'up', 120, 30);
    expect(selected.value).toEqual(['b']);
  });

  it('works with a draggable group Transformer, for a click and for a drag', async () => {
    const selected = ref(['a', 'b']);
    const current = ref(items);
    const onTransaction = vi.fn<(transaction: GroupTransaction) => void>();
    const wrapper = attach(
      defineComponent(() => {
        const getFrame = (item: Item) => item.frame;
        const selection = useSelection({
          items: current,
          selected,
          getFrame,
          onChange: ids => {
            selected.value = ids;
          },
        });
        const group = useGroup({
          items: computed(() => current.value.filter(({ id }) => selected.value.includes(id))),
          getFrame,
          onTransaction,
          onChange: updates => {
            current.value = current.value.map(
              item => updates.find(({ id }) => id === item.id) ?? item
            );
          },
        });
        return () =>
          h('div', selection.getSurfaceProps(), [
            current.value.map(({ id }) =>
              h('div', {
                key: id,
                ...selection.getItemProps(current.value.find(item => item.id === id)!),
              })
            ),
            h(Transformer, group.getTransformerProps()),
          ]);
      })
    );
    const box = wrapper.get<HTMLElement>('.frameable-transformer').element;
    pointer(box, 'down', 120, 30);
    pointer(box, 'move', 140, 30);
    pointer(box, 'up', 140, 30);
    expect(selected.value).toEqual(['a', 'b']);
    expect(current.value.map(({ frame }) => frame.x)).toEqual([30, 120, 10]);
    onTransaction.mockClear();
    click(box, 140, 30);
    await nextTick();
    expect(selected.value).toEqual(['b']);
    expect(onTransaction).not.toHaveBeenCalled();
  });

  it('goes through a disabled Transformer, like a click without it', () => {
    const selected = ref(['a', 'b']);
    const wrapper = attach(
      defineComponent(() => {
        const selection = useSelection({
          items,
          selected,
          getFrame: item => item.frame,
          onChange: ids => {
            selected.value = ids;
          },
        });
        const frame = { x: 0, y: 0, width: 200, height: 60, rotation: 0 };
        return () =>
          h('div', selection.getSurfaceProps(), [h(Transformer, { frame, disabled: true })]);
      })
    );
    const box = wrapper.get<HTMLElement>('.frameable-transformer').element;
    click(box, 120, 30);
    expect(selected.value).toEqual(['b']);
    click(box, 120, 30);
    expect(selected.value).toEqual(['b']);
    click(box, 75, 30);
    expect(selected.value).toEqual([]);
  });
});

it('selects from the keyboard', () => {
  const { selected, selection, element } = setup();
  const surface = element('surface');
  expect(surface.tabIndex).toBe(-1);
  key(element('b'), ' ');
  key(element('b'), ' ', { type: 'keyup' });
  expect(selected.value).toEqual(['b']);
  key(surface, 'a', { ctrlKey: true });
  expect(selected.value).toEqual(['a', 'b', 'c']);
  key(surface, 'Escape');
  expect(selected.value).toEqual([]);
  selection.selectAll();
  expect(selected.value).toEqual(['a', 'b', 'c']);
});
