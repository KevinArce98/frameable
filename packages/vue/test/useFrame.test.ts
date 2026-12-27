import { mount } from '@vue/test-utils';
import {
  KeepAlive,
  computed,
  defineComponent,
  effectScope,
  h,
  nextTick,
  reactive,
  ref,
  shallowRef,
} from 'vue';
import type { Ref } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { snapToFrames, snapToGrid, toStyle, useFrame } from '../src';
import type { Constraints, Frame, Snapper, Transaction, UseFrameOptions } from '../src';
import {
  attach,
  find,
  key,
  mockPointerCapture,
  nextFrame,
  phasesOf,
  pointer,
  start,
} from './helpers';

type BoxOptions = Omit<UseFrameOptions, 'frame' | 'onChange' | 'onTransaction'>;

function boxOf(frame: Ref<Frame>, options: BoxOptions = {}) {
  const onChange = vi.fn((next: Frame) => {
    frame.value = next;
  });
  const onTransaction = vi.fn<(transaction: Transaction) => void>();
  const result = {} as ReturnType<typeof useFrame>;
  const Box = defineComponent(() => {
    Object.assign(result, useFrame({ ...options, frame, onChange, onTransaction }));
    return () =>
      h(
        'div',
        {
          'data-testid': 'box',
          ...result.getKeyboardProps(),
          ...result.getDragProps(),
          style: { ...toStyle(result.frame.value), touchAction: 'none' },
        },
        [
          h('input', { 'data-testid': 'field' }),
          h('span', { 'data-testid': 'handle', ...result.getHandleProps('e') }),
          h('span', { 'data-testid': 'rotate', ...result.getRotateProps() }),
        ]
      );
  });
  return { Box, result, onChange, onTransaction };
}

function setup(options: BoxOptions = {}, initial = start) {
  const frame = ref(initial);
  const box = boxOf(frame, options);
  const wrapper = attach(box.Box);
  return { ...box, wrapper, frame, element: (id: string) => find(wrapper, id) };
}

let capture: ReturnType<typeof mockPointerCapture>;

beforeEach(() => {
  capture = mockPointerCapture();
});

describe('useFrame with a pointer', () => {
  it('drags a ref through a full transaction and renders pixels', async () => {
    const { frame, element, result, onTransaction } = setup();
    const box = element('box');
    pointer(box, 'down', 0, 0);
    expect(result.isActive.value).toBe(false);
    pointer(box, 'move', 30, 5);
    expect(result.isActive.value).toBe(true);
    await nextFrame();
    expect(frame.value).toEqual({ ...start, x: 40, y: 15 });
    expect(box.style.left).toBe('40px');
    expect(result.transaction.value).toMatchObject({ kind: 'move', delta: { x: 30, y: 5 } });
    pointer(box, 'up', 32, 5);
    expect(frame.value.x).toBe(42);
    expect(result.isActive.value).toBe(false);
    expect(result.transaction.value).toBeNull();
    expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'end']);
  });

  it('resizes and rotates from their handles', () => {
    const { frame, element } = setup();
    pointer(element('handle'), 'down', 110, 35);
    pointer(element('handle'), 'up', 140, 35);
    expect(frame.value).toEqual({ ...start, width: 130 });
    frame.value = start;
    pointer(element('rotate'), 'down', 60, 0);
    pointer(element('rotate'), 'up', 95, 35);
    expect(frame.value.rotation).toBeCloseTo(90);
  });

  it('captures the pointer, focuses the frame and keeps the press to itself', () => {
    const { wrapper, element } = setup();
    const outside = vi.fn();
    wrapper.element.parentElement?.addEventListener('pointerdown', outside);
    const press = pointer(element('handle'), 'down', 110, 35, { pointerId: 7 });
    expect(capture.setPointerCapture.mock.calls).toEqual([[7]]);
    expect(capture.setPointerCapture.mock.contexts).toEqual([element('handle')]);
    expect(document.activeElement).toBe(element('box'));
    expect(press.defaultPrevented).toBe(true);
    expect(outside).not.toHaveBeenCalled();
    pointer(element('handle'), 'up', 110, 35, { pointerId: 7 });
    expect(capture.releasePointerCapture.mock.calls).toEqual([[7]]);
    wrapper.unmount();
  });

  it('treats a short movement as a click, with a configurable threshold', async () => {
    const dragThreshold = ref(10);
    const { element, frame, onChange, onTransaction } = setup({ dragThreshold });
    const box = element('box');
    pointer(box, 'down', 0, 0);
    pointer(box, 'move', 9, 0);
    await nextFrame();
    expect(onChange).not.toHaveBeenCalled();
    pointer(box, 'up', 9, 0);
    expect(frame.value).toEqual(start);
    expect(phasesOf(onTransaction)).toEqual([]);
    dragThreshold.value = 5;
    pointer(box, 'down', 0, 0);
    pointer(box, 'up', 9, 0);
    expect(frame.value.x).toBe(19);
  });

  it('ignores presses on interactive children and on the secondary button', () => {
    const { element, onTransaction } = setup();
    pointer(element('field'), 'down', 0, 0);
    pointer(element('box'), 'down', 0, 0, { button: 2 });
    expect(onTransaction).not.toHaveBeenCalled();
  });

  it('applies Shift to a live drag without a pointer move', async () => {
    const { element, frame } = setup();
    const box = element('box');
    pointer(box, 'down', 0, 0);
    pointer(box, 'move', 30, 20);
    key(window, 'Shift', { shiftKey: true });
    await nextFrame();
    expect(frame.value).toMatchObject({ x: 40, y: 10 });
    key(window, 'Shift', { type: 'keyup' });
    await nextFrame();
    expect(frame.value).toMatchObject({ x: 40, y: 30 });
  });
});

describe('useFrame with the keyboard', () => {
  it('nudges in one transaction per key', async () => {
    const { element, frame, onTransaction } = setup();
    key(element('box'), 'ArrowRight');
    key(element('box'), 'ArrowDown', { shiftKey: true });
    key(element('box'), 'ArrowRight', { altKey: true });
    key(element('box'), ']', { ctrlKey: true });
    key(element('box'), ']', { type: 'keyup' });
    expect(frame.value).toEqual({ ...start, x: 11, y: 20, width: 101, rotation: 1 });
    expect(phasesOf(onTransaction).slice(0, 3)).toEqual(['start', 'update', 'end']);
    expect(onTransaction).toHaveBeenCalledTimes(12);
  });

  it('keeps one transaction between two Enter presses', () => {
    const { element, frame, result, onTransaction } = setup();
    const box = element('box');
    key(box, 'Enter');
    expect(result.isActive.value).toBe(true);
    key(box, 'ArrowRight');
    key(box, 'ArrowRight');
    key(box, 'Enter');
    expect(frame.value.x).toBe(12);
    expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'update', 'end']);
    expect(new Set(onTransaction.mock.calls.map(([{ id }]) => id)).size).toBe(1);
    expect(result.isActive.value).toBe(false);
  });

  it('restores the frame with Escape and confirms it on blur', () => {
    const { element, frame, onTransaction } = setup();
    const box = element('box');
    key(box, 'Enter');
    key(box, 'ArrowRight');
    key(box, 'Escape');
    expect(frame.value).toEqual(start);
    key(box, 'Enter');
    key(box, 'ArrowRight');
    box.dispatchEvent(new FocusEvent('blur'));
    expect(frame.value.x).toBe(11);
    expect(phasesOf(onTransaction)).toEqual([
      'start',
      'update',
      'cancel',
      'start',
      'update',
      'end',
    ]);
  });

  it('ignores keys that come from a nested field', () => {
    const { element, frame } = setup();
    key(element('field'), 'ArrowRight');
    expect(frame.value).toEqual(start);
  });

  it('exposes accessible attributes that follow the label', async () => {
    const label = ref('Card');
    const { element } = setup({ label });
    const box = element('box');
    expect(box.tabIndex).toBe(0);
    expect(box.getAttribute('role')).toBe('group');
    expect(box.getAttribute('aria-label')).toBe('Card');
    label.value = 'Photo';
    await nextTick();
    expect(box.getAttribute('aria-label')).toBe('Photo');
  });
});

describe('useFrame interrupted', () => {
  async function dragging(options: BoxOptions = {}) {
    const harness = setup(options);
    const box = harness.element('box');
    pointer(box, 'down', 0, 0);
    pointer(box, 'move', 30, 0);
    await nextFrame();
    expect(harness.frame.value.x).toBe(40);
    return { ...harness, box };
  }

  it.each<[string, (harness: Awaited<ReturnType<typeof dragging>>) => unknown]>([
    ['Escape', () => key(window, 'Escape')],
    ['pointercancel', ({ box }) => pointer(box, 'cancel', 30, 0)],
    ['cancel()', ({ result }) => result.cancel()],
    ['unmount', ({ wrapper }) => wrapper.unmount()],
  ])('restores the initial frame on %s', async (_, interrupt) => {
    const harness = await dragging();
    interrupt(harness);
    expect(harness.frame.value).toEqual(start);
    expect(phasesOf(harness.onTransaction)).toEqual(['start', 'update', 'cancel']);
    pointer(harness.box, 'up', 60, 0);
    await nextFrame();
    expect(harness.onTransaction).toHaveBeenCalledTimes(3);
  });

  it.each<[string, number, (harness: ReturnType<typeof setup>) => unknown]>([
    ['cancel()', 10, ({ result }) => result.cancel()],
    ['unmount', 11, ({ wrapper }) => wrapper.unmount()],
  ])('leaves a held key at the right place on %s', (_, x, interrupt) => {
    const harness = setup();
    key(harness.element('box'), 'ArrowRight');
    interrupt(harness);
    expect(harness.frame.value.x).toBe(x);
    expect(phasesOf(harness.onTransaction).at(-1)).toBe(x === 10 ? 'cancel' : 'end');
  });

  it('cancels when a disabled ref turns on and works again when it turns off', async () => {
    const disabled = ref(false);
    const { box, frame, onTransaction } = await dragging({ disabled });
    disabled.value = true;
    await nextTick();
    expect(frame.value).toEqual(start);
    expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'cancel']);
    pointer(box, 'down', 0, 0);
    expect(onTransaction).toHaveBeenCalledTimes(3);
    disabled.value = false;
    pointer(box, 'down', 0, 0);
    await nextTick();
    pointer(box, 'up', 30, 0);
    expect(frame.value.x).toBe(40);
  });

  it('removes its window listeners when the drag ends', async () => {
    const added = vi.spyOn(window, 'addEventListener');
    const removed = vi.spyOn(window, 'removeEventListener');
    const { box } = await dragging();
    pointer(box, 'up', 30, 0);
    await new Promise(resolve => setTimeout(resolve));
    const signalOf = (options: unknown) => (options as AddEventListenerOptions | undefined)?.signal;
    const typesOf = (calls: unknown[][]) => calls.map(([type]) => type).sort();
    const withSignal = added.mock.calls.filter(([, , options]) => signalOf(options));
    const withoutSignal = added.mock.calls.filter(([, , options]) => !signalOf(options));
    expect(typesOf(withoutSignal)).toContain('keydown');
    expect(typesOf(removed.mock.calls)).toEqual(typesOf(withoutSignal));
    expect(withSignal.every(([, , options]) => signalOf(options)?.aborted)).toBe(true);
    added.mockRestore();
    removed.mockRestore();
  });

  it('cancels when a kept-alive component is deactivated', async () => {
    const frame = ref(start);
    const { Box, onTransaction } = boxOf(frame);
    const visible = ref(true);
    const wrapper = attach(
      defineComponent(() => () => h(KeepAlive, () => (visible.value ? h(Box) : null)))
    );
    pointer(find(wrapper, 'box'), 'down', 0, 0);
    pointer(find(wrapper, 'box'), 'move', 9, 0);
    visible.value = false;
    await nextTick();
    expect(phasesOf(onTransaction)).toEqual(['start', 'cancel']);
    visible.value = true;
    await nextTick();
    pointer(find(wrapper, 'box'), 'down', 0, 0);
    pointer(find(wrapper, 'box'), 'move', 9, 0);
    expect(phasesOf(onTransaction)).toEqual(['start', 'cancel', 'start']);
  });

  it('works in a plain effect scope and cancels when it stops', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const frame = ref(start);
    const onTransaction = vi.fn<(transaction: Transaction) => void>();
    const scope = effectScope();
    const props = scope.run(() =>
      useFrame({
        frame,
        onChange: next => {
          frame.value = next;
        },
        onTransaction,
      }).getDragProps()
    );
    const element = document.createElement('div');
    element.addEventListener('pointerdown', event => props?.onPointerdown(event));
    element.addEventListener('pointermove', event => props?.onPointermove(event));
    pointer(element, 'down', 0, 0);
    pointer(element, 'move', 9, 0);
    scope.stop();
    expect(phasesOf(onTransaction)).toEqual(['start', 'cancel']);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe('useFrame options', () => {
  const bounds: Frame = { x: 0, y: 0, width: 130, height: 500, rotation: 0 };

  it('reads constraints from a getter, even when they change mid-drag', async () => {
    const limited = ref(false);
    const constraints = (): Constraints => (limited.value ? { bounds } : {});
    const { element, frame } = setup({ constraints });
    const box = element('box');
    pointer(box, 'down', 0, 0);
    pointer(box, 'move', 50, 0);
    await nextFrame();
    expect(frame.value.x).toBe(60);
    limited.value = true;
    pointer(box, 'up', 50, 0);
    expect(frame.value.x).toBe(30);
  });

  it('lists the allowed operations reactively', () => {
    const constraints = ref<Constraints>({});
    const { result } = setup({ constraints });
    expect(result.operations.value).toEqual(['move', 'resize', 'rotate', 'skew']);
    constraints.value = { operations: ['resize'] };
    expect(result.operations.value).toEqual(['resize']);
  });

  it('snaps with a plain function and publishes its guides', async () => {
    const snap = vi.fn<Snapper>((candidate, context) =>
      snapToFrames([{ x: 100, y: 200, width: 20, height: 10, rotation: 0 }])(candidate, context)
    );
    const { element, frame, result } = setup({ snap });
    const box = element('box');
    expect(snap).not.toHaveBeenCalled();
    pointer(box, 'down', 0, 0);
    pointer(box, 'move', 88, 0);
    await nextFrame();
    expect(frame.value.x).toBe(100);
    expect(result.guides.value.map(({ axis }) => axis)).toContain('x');
    expect(snap.mock.calls.every(([candidate]) => candidate !== undefined)).toBe(true);
    pointer(box, 'up', 88, 0);
    expect(result.guides.value).toEqual([]);
  });

  it('snaps with the current value of a computed list', () => {
    const size = ref(0);
    const snap = computed(() => (size.value ? [snapToGrid(size.value)] : []));
    const { element, frame } = setup({ snap });
    const dragTo = (x: number) => {
      frame.value = start;
      pointer(element('box'), 'down', 0, 0);
      pointer(element('box'), 'up', x, 0);
      return frame.value.x;
    };
    expect(dragTo(33)).toBe(43);
    size.value = 20;
    expect(dragTo(33)).toBe(40);
  });

  it('accepts a getter over props', async () => {
    const onChange = vi.fn();
    const Box = defineComponent({
      props: { x: { type: Number, required: true } },
      setup(props) {
        const { frame, getDragProps } = useFrame({
          frame: () => ({ ...start, x: props.x }),
          onChange,
        });
        return () => h('div', { ...getDragProps(), title: String(frame.value.x) });
      },
    });
    const wrapper = mount(Box, { props: { x: 1 } });
    await wrapper.setProps({ x: 5 });
    expect(wrapper.attributes('title')).toBe('5');
    pointer(wrapper.element, 'down', 0, 0);
    pointer(wrapper.element, 'up', 30, 0);
    expect(onChange).toHaveBeenLastCalledWith({ ...start, x: 35 });
  });

  it('keeps the initial frame of a reactive object that is mutated in place', async () => {
    const frame = reactive({ ...start });
    const onTransaction = vi.fn<(transaction: Transaction) => void>();
    const wrapper = mount(
      defineComponent(() => {
        const { getDragProps } = useFrame({
          frame,
          onChange: next => Object.assign(frame, next),
          onTransaction,
        });
        return () => h('div', getDragProps());
      })
    );
    pointer(wrapper.element, 'down', 0, 0);
    for (const x of [10, 20, 30]) {
      pointer(wrapper.element, 'move', x, 0);
      await nextFrame();
      expect(frame.x).toBe(10 + x);
    }
    expect(onTransaction.mock.lastCall?.[0]).toMatchObject({ initial: start, delta: { x: 30 } });
    key(window, 'Escape');
    expect(frame).toEqual(start);
  });

  it('continues from its own frame while the parent has not rendered yet', () => {
    const frame = shallowRef(start);
    const pending: Frame[] = [];
    const wrapper = mount(
      defineComponent(() => {
        const { getKeyboardProps } = useFrame({ frame, onChange: next => pending.push(next) });
        return () => h('div', getKeyboardProps());
      })
    );
    key(wrapper.element, 'Enter');
    key(wrapper.element, 'ArrowRight');
    key(wrapper.element, 'ArrowRight');
    expect(pending.map(({ x }) => x)).toEqual([11, 12]);
  });
});

describe('useFrame beyond dragging', () => {
  it('transforms in one programmatic transaction', () => {
    const { frame, result, onTransaction } = setup();
    result.transform({ x: 40, rotation: 15 });
    expect(frame.value).toEqual({ ...start, x: 40, rotation: 15 });
    expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'end']);
    expect(onTransaction.mock.lastCall?.[0].source).toBe('programmatic');
  });

  it('takes reactive keyboard steps and reports a duplicate', () => {
    const onDuplicate = vi.fn<(transaction: Transaction) => void>();
    const keyboardSteps = ref({ distance: 5 });
    const { frame, wrapper } = setup({ keyboardSteps, onDuplicate });
    const box = find(wrapper, 'box');
    key(box, 'ArrowRight');
    keyboardSteps.value = { distance: 2 };
    key(box, 'ArrowRight');
    expect(frame.value.x).toBe(17);
    pointer(box, 'down', 0, 0, { altKey: true });
    pointer(box, 'up', 30, 0, { altKey: true });
    expect(onDuplicate).toHaveBeenCalledOnce();
    expect(onDuplicate.mock.lastCall?.[0]).toMatchObject({
      duplicate: true,
      initial: { x: 17 },
      frame: { x: 47 },
    });
  });
});
