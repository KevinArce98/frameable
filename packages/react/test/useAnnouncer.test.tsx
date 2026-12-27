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
  it('announces what a transaction did', () => {
    const { run } = setup();
    run(({ onTransaction }) => onTransaction(transaction({ phase: 'end' })));
    expect(region().textContent).toBe('Moved to 10, 20');
  });

  it('stays silent while a pointer moves', () => {
    const { run } = setup();
    run(({ announce }) => announce('before'));
    run(({ onTransaction }) => onTransaction(transaction({ source: 'pointer' })));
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
