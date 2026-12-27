import { mount } from '@vue/test-utils';
import { defineComponent, h, nextTick, ref } from 'vue';
import { describe, expect, it, vi } from 'vitest';
import { useAnnouncer, useFrame } from '../src';
import type { AnyTransaction, Transaction, UseAnnouncerOptions, UseAnnouncerResult } from '../src';
import { attach, find, key, start } from './helpers';

function setup(options?: UseAnnouncerOptions) {
  let announcer: UseAnnouncerResult | undefined;
  const wrapper = mount(
    defineComponent(() => {
      const result = useAnnouncer(options);
      announcer = result;
      return () => h('div', result.getLiveRegionProps());
    })
  );
  return { region: wrapper.element as HTMLElement, announcer: announcer as UseAnnouncerResult };
}

const transaction = (overrides: Partial<Transaction>): Transaction =>
  ({
    id: 't1',
    kind: 'move',
    phase: 'end',
    initial: start,
    frame: { ...start, x: 20 },
    delta: { x: 10 },
    modifiers: { shift: false, alt: false, meta: false, ctrl: false },
    source: 'pointer',
    ...overrides,
  }) as Transaction;

describe('useAnnouncer', () => {
  it('renders an empty, polite and visually hidden region', () => {
    const { region } = setup();
    expect(region.textContent).toBe('');
    expect(region.getAttribute('role')).toBe('status');
    expect(region.getAttribute('aria-live')).toBe('polite');
    expect(region.getAttribute('aria-atomic')).toBe('true');
    expect(region.style).toMatchObject({ position: 'absolute', width: '1px', overflow: 'hidden' });
  });

  it('changes the text every time a message is repeated', async () => {
    const { region, announcer } = setup();
    const texts: (string | null)[] = [];
    for (let time = 0; time < 3; time += 1) {
      announcer.announce('Saved');
      await nextTick();
      texts.push(region.textContent);
    }
    expect(texts).toEqual(['Saved', 'Saved\u00a0', 'Saved']);
  });

  it('compares with the text on the page, not with the last message of the tick', async () => {
    const { region, announcer } = setup();
    announcer.announce('x 10, y 20');
    await nextTick();
    announcer.announce('Moving');
    announcer.announce('x 10, y 20');
    await nextTick();
    expect(region.textContent).toBe('x 10, y 20\u00a0');
  });

  it('clears the region with an empty message', async () => {
    const { region, announcer } = setup();
    for (const [message, text] of [
      ['Saved', 'Saved'],
      ['', ''],
      ['', ''],
    ] as const) {
      announcer.announce(message);
      await nextTick();
      expect(region.textContent).toBe(text);
    }
  });

  it.each<[string, Partial<Transaction>, string]>([
    ['the end of a move', {}, 'Moved to 20, 10'],
    ['a cancel', { phase: 'cancel' }, 'Canceled'],
    ['a pointer start', { phase: 'start' }, ''],
    ['the start of a pinch', { phase: 'start', kind: 'pinch' }, ''],
  ])('describes %s', async (_, overrides, message) => {
    const { region, announcer } = setup();
    announcer.onTransaction(transaction(overrides));
    await nextTick();
    expect(region.textContent).toBe(message);
  });

  it('says nothing when a pinch takes over a drag', async () => {
    const { region, announcer } = setup();
    announcer.onTransaction(transaction({ phase: 'cancel' }));
    announcer.onTransaction(transaction({ phase: 'start', kind: 'pinch' }));
    await nextTick();
    expect(region.textContent).toBe('');
  });

  it('uses a custom format and treats null as silence', async () => {
    const format = vi.fn(({ phase }: AnyTransaction) => (phase === 'end' ? 'Listo' : null));
    const { region, announcer } = setup({ format });
    announcer.onTransaction(transaction({}));
    announcer.onTransaction(transaction({ phase: 'cancel' }));
    await nextTick();
    expect(region.textContent).toBe('Listo');
  });

  it('plugs into useFrame', async () => {
    const wrapper = attach(
      defineComponent(() => {
        const frame = ref(start);
        const { onTransaction, getLiveRegionProps } = useAnnouncer();
        const { getKeyboardProps } = useFrame({
          frame,
          onTransaction,
          onChange: next => {
            frame.value = next;
          },
        });
        return () => [
          h('div', { 'data-testid': 'box', ...getKeyboardProps() }),
          h('div', { 'data-testid': 'region', ...getLiveRegionProps() }),
        ];
      })
    );
    key(find(wrapper, 'box'), 'ArrowRight');
    key(find(wrapper, 'box'), 'ArrowRight', { type: 'keyup' });
    await nextTick();
    expect(find(wrapper, 'region').textContent).toBe('Moved to 11, 10');
  });
});
