import { act, fireEvent, render, screen } from '@testing-library/react';
import { createRef, useImperativeHandle, useState } from 'react';
import type { RefObject } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { frameDelta, useAnnouncer, useFrame, useGroup } from '../src';
import type {
  AnyTransaction,
  Frame,
  Transaction,
  UseAnnouncerOptions,
  UseAnnouncerResult,
} from '../src';

const initial: Frame = { x: 0, y: 0, width: 80, height: 40, rotation: 0 };

function transaction(
  overrides: Partial<Transaction>,
  change: Partial<Frame> = { x: 10.4, y: 19.6 }
): Transaction {
  const frame = { ...initial, ...change };
  return {
    id: 't1',
    kind: 'move',
    phase: 'update',
    initial,
    frame,
    delta: frameDelta(initial, frame),
    modifiers: { shift: false, alt: false, meta: false, ctrl: false },
    source: 'keyboard',
    ...overrides,
  } as Transaction;
}

function Announcer({
  resultRef,
  ...options
}: UseAnnouncerOptions & { resultRef: RefObject<UseAnnouncerResult | null> }) {
  const announcer = useAnnouncer(options);
  useImperativeHandle(resultRef, () => announcer);
  return <div {...announcer.getLiveRegionProps()} />;
}

function setup(options: UseAnnouncerOptions = {}) {
  const resultRef = createRef<UseAnnouncerResult>();
  const { rerender } = render(<Announcer {...options} resultRef={resultRef} />);
  return {
    resultRef,
    update: (next: UseAnnouncerOptions) => rerender(<Announcer {...next} resultRef={resultRef} />),
    run: (use: (announcer: UseAnnouncerResult) => void) =>
      act(() => use(resultRef.current as UseAnnouncerResult)),
  };
}

const region = () => screen.getByRole('status');
const spoken = () => region().textContent?.replace(/\u00a0+$/, '');

describe('useAnnouncer live region', () => {
  it('starts empty, polite, atomic and visually hidden', () => {
    setup();
    expect(region().textContent).toBe('');
    expect(region().getAttribute('aria-live')).toBe('polite');
    expect(region().getAttribute('aria-atomic')).toBe('true');
    expect(region().style).toMatchObject({ position: 'absolute', width: '1px', height: '1px' });
    expect(region().style.overflow).toBe('hidden');
  });

  it('shows the announced message', () => {
    const { run } = setup();
    run(({ announce }) => announce('Two items selected'));
    expect(region().textContent).toBe('Two items selected');
  });

  it('changes the text every time the same message is repeated', () => {
    const { run } = setup();
    const texts = [1, 2, 3, 4].map(() => {
      run(({ announce }) => announce('Saved'));
      expect(spoken()).toBe('Saved');
      return region().textContent;
    });
    texts.slice(1).forEach((text, index) => expect(text).not.toBe(texts[index]));
  });

  it('changes the text when another message precedes the repeated one in the same batch', () => {
    const { run } = setup();
    run(({ announce }) => announce('x 10, y 20'));
    const before = region().textContent;
    run(({ announce }) => {
      announce('Moving');
      announce('x 10, y 20');
    });
    expect(spoken()).toBe('x 10, y 20');
    expect(region().textContent).not.toBe(before);
  });

  it('keeps its callbacks stable across renders and messages', () => {
    const { resultRef, run, update } = setup();
    const { announce, onTransaction } = resultRef.current as UseAnnouncerResult;
    run(() => announce('Hello'));
    update({ format: () => 'custom' });
    expect(resultRef.current?.announce).toBe(announce);
    expect(resultRef.current?.onTransaction).toBe(onTransaction);
    run(() => onTransaction(transaction({})));
    expect(region().textContent).toBe('custom');
  });
});

describe('useAnnouncer default messages', () => {
  const starting = 'Moving. Use the arrow keys, Enter to confirm, Escape to cancel.';
  const size = { width: 100.4, height: 49.8 };

  it.each<[string, Partial<Transaction>, Partial<Frame>, string]>([
    ['keyboard move start', { phase: 'start' }, {}, starting],
    [
      'keyboard resize start',
      { phase: 'start', kind: 'resize' },
      {},
      'Resizing. Use Alt and the arrow keys, Enter to confirm, Escape to cancel.',
    ],
    [
      'keyboard rotate start',
      { phase: 'start', kind: 'rotate' },
      {},
      'Rotating. Use Command or Control and the bracket keys, Enter to confirm, Escape to cancel.',
    ],
    ['keyboard move', {}, { x: 10.4, y: 19.6 }, 'x 10, y 20'],
    ['keyboard resize', { kind: 'resize' }, size, '100 by 50'],
    ['keyboard rotate', { kind: 'rotate' }, { rotation: 44.7 }, '45 degrees'],
    ['keyboard rotate by one', { kind: 'rotate' }, { rotation: -1 }, '-1 degree'],
    ['a rounded negative zero', {}, { x: -0.2, y: 3 }, 'x 0, y 3'],
    ['move end', { phase: 'end' }, { x: 10.4, y: 19.6 }, 'Moved to 10, 20'],
    ['resize end', { phase: 'end', kind: 'resize' }, size, 'Resized to 100 by 50'],
    ['rotate end', { phase: 'end', kind: 'rotate' }, { rotation: 45 }, 'Rotated to 45 degrees'],
    ['pinch end', { phase: 'end', kind: 'pinch' }, size, 'Resized to 100 by 50'],
    [
      'pinch move and turn',
      { phase: 'end', kind: 'pinch' },
      { x: 5, y: 6, rotation: 30 },
      'Moved to 5, 6. Rotated to 30 degrees',
    ],
    [
      'flip end',
      { phase: 'end', kind: 'resize' },
      { ...size, flipX: true },
      'Resized to 100 by 50, flipped',
    ],
    ['a keyboard end without changes', { phase: 'end' }, {}, 'No change'],
    ['pointer end', { phase: 'end', source: 'pointer' }, { x: 5, y: 6 }, 'Moved to 5, 6'],
    ['keyboard cancel', { phase: 'cancel' }, {}, 'Canceled'],
    ['pointer cancel', { phase: 'cancel', source: 'pointer' }, {}, 'Canceled'],
  ])('announces %s', (_, overrides, change, message) => {
    const { run } = setup();
    run(({ onTransaction }) => onTransaction(transaction(overrides, change)));
    expect(region().textContent).toBe(message);
  });

  it.each<[string, Partial<Transaction>, Partial<Frame>]>([
    ['pointer start', { phase: 'start', source: 'pointer' }, {}],
    ['pointer update', { source: 'pointer' }, { x: 10 }],
    ['an end without changes', { phase: 'end', source: 'pointer' }, {}],
    ['a full turn', { phase: 'end', kind: 'rotate', source: 'pointer' }, { rotation: 360 }],
  ])('stays silent on %s', (_, overrides, change) => {
    const { run } = setup();
    run(({ announce }) => announce('before'));
    run(({ onTransaction }) => onTransaction(transaction(overrides, change)));
    expect(region().textContent).toBe('before');
  });
});

describe('useAnnouncer format', () => {
  it('replaces the default messages and treats null as silence', () => {
    const format = vi.fn(({ phase }: AnyTransaction) => (phase === 'end' ? 'Listo' : null));
    const { run } = setup({ format });
    run(({ onTransaction }) => onTransaction(transaction({ phase: 'start' })));
    expect(region().textContent).toBe('');
    run(({ onTransaction }) => onTransaction(transaction({ phase: 'end' })));
    expect(region().textContent).toBe('Listo');
  });

  it('plugs into useFrame', () => {
    function Box() {
      const [frame, setFrame] = useState(initial);
      const { onTransaction, getLiveRegionProps } = useAnnouncer();
      const { getKeyboardProps } = useFrame({ frame, onChange: setFrame, onTransaction });
      return (
        <>
          <div data-testid="box" {...getKeyboardProps()} />
          <div {...getLiveRegionProps()} />
        </>
      );
    }
    render(<Box />);
    fireEvent.keyDown(screen.getByTestId('box'), { key: 'ArrowRight' });
    fireEvent.keyUp(screen.getByTestId('box'), { key: 'ArrowRight' });
    expect(spoken()).toBe('Moved to 1, 0');
  });

  it('accepts the transactions of useGroup', () => {
    function Group() {
      const [items, setItems] = useState([
        { id: 'a', frame: initial },
        { id: 'b', frame: { ...initial, x: 200 } },
      ]);
      const { onTransaction, getLiveRegionProps } = useAnnouncer();
      const { getKeyboardProps } = useGroup({
        items,
        getFrame: item => item.frame,
        onChange: setItems,
        onTransaction,
      });
      return (
        <>
          <div data-testid="group" {...getKeyboardProps()} />
          <div {...getLiveRegionProps()} />
        </>
      );
    }
    render(<Group />);
    fireEvent.keyDown(screen.getByTestId('group'), { key: 'ArrowDown' });
    fireEvent.keyUp(screen.getByTestId('group'), { key: 'ArrowDown' });
    expect(spoken()).toBe('Moved to 0, 1');
  });
});
