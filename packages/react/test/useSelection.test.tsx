import { act, fireEvent, render, screen } from '@testing-library/react';
import { createRef, useImperativeHandle, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Surface, Transformer, identity, useGroup, useSelection } from '../src';
import { nextFrame, phasesOf, pointer } from './helpers';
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

type Item = { id: string; frame: Frame };

const items: Item[] = [
  { id: 'a', frame: { x: 10, y: 10, width: 40, height: 40, rotation: 0 } },
  { id: 'b', frame: { x: 100, y: 10, width: 40, height: 40, rotation: 0 } },
  { id: 'c', frame: { x: 10, y: 100, width: 40, height: 40, rotation: 0 } },
];

function Harness({
  initialSelected = [],
  disabled = false,
  onTransaction,
  expose,
}: {
  initialSelected?: string[];
  disabled?: boolean;
  onTransaction?: (t: SelectionTransaction) => void;
  expose?: (selected: readonly string[]) => void;
}) {
  const [selected, setSelected] = useState(initialSelected);
  const sel = useSelection({
    items,
    selected,
    onChange: setSelected,
    getFrame: item => item.frame,
    disabled,
    ...(onTransaction ? { onTransaction } : {}),
  });
  expose?.(selected);
  return (
    <div data-testid="surface" {...sel.getSurfaceProps()}>
      {items.map(item => (
        <div key={item.id} data-testid={item.id} {...sel.getItemProps(item)} />
      ))}
      <output data-testid="marquee">{sel.marquee ? 'visible' : 'hidden'}</output>
    </div>
  );
}

function selectedIds(): string {
  return screen
    .getAllByTestId(/^[abc]$/)
    .filter(element => element.hasAttribute('data-frameable-selected'))
    .map(element => element.dataset.testid)
    .join(',');
}

describe('useSelection item clicks', () => {
  it('selects an item on pointer down', () => {
    render(<Harness />);
    fireEvent.pointerDown(screen.getByTestId('b'), pointer(0, 0));
    expect(selectedIds()).toBe('b');
  });

  it('toggles with shift', () => {
    render(<Harness initialSelected={['a']} />);
    fireEvent.pointerDown(screen.getByTestId('b'), pointer(0, 0, { shiftKey: true }));
    expect(selectedIds()).toBe('a,b');
    fireEvent.pointerUp(screen.getByTestId('b'), pointer(0, 0, { shiftKey: true }));
    fireEvent.pointerDown(screen.getByTestId('a'), pointer(0, 0, { shiftKey: true }));
    expect(selectedIds()).toBe('a,b');
    fireEvent.pointerUp(screen.getByTestId('a'), pointer(0, 0, { shiftKey: true }));
    expect(selectedIds()).toBe('b');
  });

  it('keeps a multi selection when pressing an already selected item', () => {
    render(<Harness initialSelected={['a', 'b']} />);
    fireEvent.pointerDown(screen.getByTestId('a'), pointer(0, 0));
    expect(selectedIds()).toBe('a,b');
  });
});

describe('useSelection marquee', () => {
  it('selects intersected items when the drag ends', () => {
    const onTransaction = vi.fn();
    render(<Harness onTransaction={onTransaction} />);
    const surface = screen.getByTestId('surface');
    fireEvent.pointerDown(surface, pointer(0, 0));
    fireEvent.pointerMove(surface, pointer(120, 60));
    fireEvent.pointerUp(surface, pointer(120, 60));
    expect(selectedIds()).toBe('a,b');
    const phases = onTransaction.mock.calls.map(([t]) => t.phase);
    expect(phases[0]).toBe('start');
    expect(phases[phases.length - 1]).toBe('end');
  });

  it('clears the selection on a plain background click', () => {
    render(<Harness initialSelected={['a']} />);
    const surface = screen.getByTestId('surface');
    fireEvent.pointerDown(surface, pointer(300, 300));
    fireEvent.pointerUp(surface, pointer(300, 300));
    expect(selectedIds()).toBe('');
  });

  it('keeps the selection on a shift click of the background', () => {
    render(<Harness initialSelected={['a']} />);
    const surface = screen.getByTestId('surface');
    fireEvent.pointerDown(surface, pointer(300, 300, { shiftKey: true }));
    fireEvent.pointerUp(surface, pointer(300, 300));
    expect(selectedIds()).toBe('a');
  });

  it('restores the previous selection on Escape', async () => {
    const onTransaction = vi.fn();
    render(<Harness initialSelected={['c']} onTransaction={onTransaction} />);
    const surface = screen.getByTestId('surface');
    fireEvent.pointerDown(surface, pointer(0, 0));
    fireEvent.pointerMove(surface, pointer(120, 60));
    await nextFrame();
    expect(selectedIds()).toBe('a,b');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(selectedIds()).toBe('c');
    fireEvent.pointerUp(surface, pointer(120, 60));
    expect(selectedIds()).toBe('c');
    expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'cancel']);
  });

  it('keeps the selection when Escape comes before the first frame of a marquee', () => {
    render(<Harness initialSelected={['c']} />);
    const surface = screen.getByTestId('surface');
    fireEvent.pointerDown(surface, pointer(0, 0));
    fireEvent.pointerMove(surface, pointer(40, 20));
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.pointerUp(surface, pointer(120, 60));
    expect(selectedIds()).toBe('c');
  });

  it('ignores presses that start on interactive children', () => {
    const onTransaction = vi.fn();
    render(<Harness onTransaction={onTransaction} />);
    const input = document.createElement('input');
    screen.getByTestId('surface').appendChild(input);
    fireEvent.pointerDown(input, pointer(0, 0));
    expect(onTransaction).not.toHaveBeenCalled();
  });

  it('starts on a child when the interactive match is outside the surface', () => {
    const container = document.createElement('div');
    container.setAttribute('contenteditable', 'true');
    document.body.appendChild(container);
    const onTransaction = vi.fn();
    render(<Harness onTransaction={onTransaction} />, { container });
    fireEvent.pointerDown(screen.getByTestId('marquee'), pointer(0, 0));
    fireEvent.pointerMove(screen.getByTestId('marquee'), pointer(9, 0));
    expect(phasesOf(onTransaction)).toEqual(['start']);
  });

  it('starts on a child with contenteditable set to false', () => {
    const onTransaction = vi.fn();
    render(<Harness onTransaction={onTransaction} />);
    const child = screen.getByTestId('marquee');
    child.setAttribute('contenteditable', 'false');
    fireEvent.pointerDown(child, pointer(0, 0));
    fireEvent.pointerMove(child, pointer(9, 0));
    expect(phasesOf(onTransaction)).toEqual(['start']);
  });

  it('cancels a live marquee when it becomes disabled', async () => {
    const onTransaction = vi.fn();
    const props = { initialSelected: ['c'], onTransaction };
    const { rerender } = render(<Harness {...props} />);
    const surface = screen.getByTestId('surface');
    fireEvent.pointerDown(surface, pointer(0, 0));
    fireEvent.pointerMove(surface, pointer(120, 60));
    await nextFrame();
    expect(selectedIds()).toBe('a,b');
    rerender(<Harness {...props} disabled />);
    expect(selectedIds()).toBe('c');
    expect(screen.getByTestId('marquee').textContent).toBe('hidden');
    fireEvent.pointerUp(surface, pointer(120, 60));
    expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'cancel']);
  });

  it('cancels a live marquee and restores the selection when it unmounts', async () => {
    const onTransaction = vi.fn();
    const { unmount } = render(<Harness initialSelected={['c']} onTransaction={onTransaction} />);
    const surface = screen.getByTestId('surface');
    fireEvent.pointerDown(surface, pointer(0, 0));
    fireEvent.pointerMove(surface, pointer(120, 60));
    await nextFrame();
    unmount();
    expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'cancel']);
    expect(onTransaction.mock.lastCall?.[0].selected).toEqual(['c']);
  });

  it('applies Shift and Alt to a live marquee without a pointer move', async () => {
    render(<Harness initialSelected={['a', 'c']} />);
    const surface = screen.getByTestId('surface');
    fireEvent.pointerDown(surface, pointer(0, 0));
    fireEvent.pointerMove(surface, pointer(120, 60));
    await nextFrame();
    expect(selectedIds()).toBe('a,b');
    fireEvent.keyDown(window, { key: 'Shift', shiftKey: true });
    await nextFrame();
    expect(selectedIds()).toBe('a,b,c');
    fireEvent.keyUp(window, { key: 'Shift', shiftKey: false });
    await nextFrame();
    expect(selectedIds()).toBe('a,b');
    fireEvent.keyDown(window, { key: 'Alt', altKey: true });
    await nextFrame();
    expect(selectedIds()).toBe('c');
  });

  it('does not open a marquee from a modifier key before the drag threshold', async () => {
    const onTransaction = vi.fn();
    render(<Harness initialSelected={['c']} onTransaction={onTransaction} />);
    fireEvent.pointerDown(screen.getByTestId('surface'), pointer(0, 0));
    fireEvent.keyDown(window, { key: 'Shift', shiftKey: true });
    await nextFrame();
    expect(phasesOf(onTransaction)).toEqual([]);
    expect(selectedIds()).toBe('c');
  });

  it('does not cancel when Escape is released', () => {
    const onTransaction = vi.fn();
    render(<Harness onTransaction={onTransaction} />);
    fireEvent.pointerDown(screen.getByTestId('surface'), pointer(0, 0));
    fireEvent.pointerMove(screen.getByTestId('surface'), pointer(9, 0));
    fireEvent.keyUp(window, { key: 'Escape' });
    expect(phasesOf(onTransaction)).toEqual(['start']);
  });

  it('removes its key listeners when the marquee ends', () => {
    const added = vi.spyOn(window, 'addEventListener');
    const removed = vi.spyOn(window, 'removeEventListener');
    const keyListeners = (spy: { mock: { calls: unknown[][] } }) =>
      spy.mock.calls
        .filter(([type]) => type === 'keydown' || type === 'keyup')
        .map(([type, listener]) => [type, listener]);
    render(<Harness />);
    const surface = screen.getByTestId('surface');
    fireEvent.pointerDown(surface, pointer(0, 0));
    fireEvent.pointerUp(surface, pointer(0, 0));
    expect(keyListeners(added).map(([type]) => type)).toEqual(['keydown', 'keyup']);
    expect(keyListeners(removed)).toEqual(keyListeners(added));
    added.mockRestore();
    removed.mockRestore();
  });
});

const square = (id: string, x: number, y: number, rotation = 0): Item => ({
  id,
  frame: { x, y, width: 40, height: 40, rotation },
});

type BoardProps = Partial<
  Omit<UseSelectionOptions<Item>, 'items' | 'selected' | 'getFrame' | 'getId'>
> & {
  initialSelected?: string[];
  boardItems?: Item[];
  children?: ReactNode;
  itemChildren?: ReactNode;
  surfaceProps?: Parameters<UseSelectionResult<Item>['getSurfaceProps']>[0];
  itemProps?: Parameters<UseSelectionResult<Item>['getItemProps']>[1];
  resultRef?: RefObject<UseSelectionResult<Item> | null>;
};

function Board({
  initialSelected = [],
  boardItems = items,
  children,
  itemChildren,
  surfaceProps,
  itemProps,
  resultRef,
  onChange,
  ...options
}: BoardProps) {
  const [selected, setSelected] = useState<string[]>(initialSelected);
  const result = useSelection({
    ...options,
    items: boardItems,
    selected,
    getFrame: item => item.frame,
    onChange: ids => {
      setSelected(ids);
      onChange?.(ids);
    },
  });
  useImperativeHandle(resultRef, () => result);
  return (
    <div data-testid="surface" {...result.getSurfaceProps(surfaceProps)}>
      {boardItems.map(item => (
        <div key={item.id} data-testid={item.id} {...result.getItemProps(item, itemProps)}>
          {itemChildren}
        </div>
      ))}
      {children}
      <output data-testid="marquee">{result.marquee ? 'visible' : 'hidden'}</output>
      <output data-testid="ids">{selected.join()}</output>
    </div>
  );
}

const ids = () => screen.getByTestId('ids').textContent;

function click(element: Element, x = 0, y = 0, extra: object = {}) {
  fireEvent.pointerDown(element, pointer(x, y, extra));
  fireEvent.pointerUp(element, pointer(x, y, extra));
}

describe('useSelection click on a multi selection', () => {
  it('selects only the clicked member on release', () => {
    render(<Board initialSelected={['a', 'b']} />);
    fireEvent.pointerDown(screen.getByTestId('a'), pointer(20, 20));
    expect(ids()).toBe('a,b');
    fireEvent.pointerUp(screen.getByTestId('a'), pointer(20, 20));
    expect(ids()).toBe('a');
  });

  it('tolerates movement below the drag threshold', () => {
    render(<Board initialSelected={['a', 'b']} dragThreshold={10} />);
    const a = screen.getByTestId('a');
    fireEvent.pointerDown(a, pointer(20, 20));
    fireEvent.pointerMove(a, pointer(29, 20));
    fireEvent.pointerUp(a, pointer(29, 20));
    expect(ids()).toBe('a');
  });

  it('keeps the selection after a drag, even when it returns to its origin', () => {
    render(<Board initialSelected={['a', 'b']} />);
    const a = screen.getByTestId('a');
    fireEvent.pointerDown(a, pointer(20, 20));
    fireEvent.pointerMove(a, pointer(23, 20));
    fireEvent.pointerMove(a, pointer(20, 20));
    fireEvent.pointerUp(a, pointer(20, 20));
    expect(ids()).toBe('a,b');
  });

  it('keeps the selection when the release itself is past the threshold', () => {
    render(<Board initialSelected={['a', 'b']} />);
    const a = screen.getByTestId('a');
    fireEvent.pointerDown(a, pointer(20, 20));
    fireEvent.pointerUp(a, pointer(60, 20));
    expect(ids()).toBe('a,b');
  });

  it('still recognizes a motionless click when the threshold is zero', () => {
    render(<Board initialSelected={['a', 'b']} dragThreshold={0} />);
    click(screen.getByTestId('a'), 20, 20);
    expect(ids()).toBe('a');
  });

  it('toggles once with shift and does not collapse on release', () => {
    const onChange = vi.fn();
    render(<Board initialSelected={['a', 'b', 'c']} onChange={onChange} />);
    click(screen.getByTestId('a'), 20, 20, { shiftKey: true });
    expect(ids()).toBe('b,c');
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('does not report a change when the only selected item is clicked', () => {
    const onChange = vi.fn();
    render(<Board initialSelected={['a']} onChange={onChange} />);
    click(screen.getByTestId('a'), 20, 20);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('follows only the pointer that pressed', () => {
    render(<Board initialSelected={['a', 'b']} />);
    const a = screen.getByTestId('a');
    fireEvent.pointerDown(a, pointer(20, 20));
    fireEvent.pointerMove(a, pointer(90, 90, { pointerId: 2 }));
    fireEvent.pointerUp(a, pointer(20, 20, { pointerId: 2 }));
    expect(ids()).toBe('a,b');
    fireEvent.pointerUp(a, pointer(20, 20));
    expect(ids()).toBe('a');
  });

  it('follows the latest press when a second pointer lands on another member', () => {
    render(<Board initialSelected={['a', 'b']} />);
    fireEvent.pointerDown(screen.getByTestId('a'), pointer(20, 20));
    fireEvent.pointerDown(screen.getByTestId('b'), pointer(110, 20, { pointerId: 2 }));
    fireEvent.pointerUp(screen.getByTestId('a'), pointer(20, 20));
    expect(ids()).toBe('a,b');
    fireEvent.pointerUp(screen.getByTestId('b'), pointer(110, 20, { pointerId: 2 }));
    expect(ids()).toBe('b');
  });

  it('follows the latest press without surface props', () => {
    function ItemsOnly() {
      const [selected, setSelected] = useState(['a', 'b']);
      const { getItemProps } = useSelection({
        items,
        selected,
        onChange: setSelected,
        getFrame: item => item.frame,
      });
      return (
        <>
          {items.map(item => (
            <div key={item.id} data-testid={item.id} {...getItemProps(item)} />
          ))}
          <output data-testid="ids">{selected.join()}</output>
        </>
      );
    }
    render(<ItemsOnly />);
    fireEvent.pointerDown(screen.getByTestId('a'), pointer(20, 20));
    fireEvent.pointerDown(screen.getByTestId('c'), pointer(20, 110, { pointerId: 2 }));
    fireEvent.pointerUp(screen.getByTestId('a'), pointer(20, 20));
    expect(ids()).toBe('c');
  });

  it.each<[string, () => void]>([
    ['Escape', () => fireEvent.keyDown(window, { key: 'Escape' })],
    ['pointercancel', () => fireEvent.pointerCancel(screen.getByTestId('a'), pointer(20, 20))],
  ])('keeps the selection when %s aborts the press', (_, abort) => {
    render(<Board initialSelected={['a', 'b']} />);
    fireEvent.pointerDown(screen.getByTestId('a'), pointer(20, 20));
    abort();
    fireEvent.pointerUp(screen.getByTestId('a'), pointer(20, 20));
    expect(ids()).toBe('a,b');
    click(screen.getByTestId('a'), 20, 20);
    expect(ids()).toBe('a');
  });

  it('keeps the selection when cancel aborts the press', () => {
    const resultRef = createRef<UseSelectionResult<Item>>();
    render(<Board initialSelected={['a', 'b']} resultRef={resultRef} />);
    fireEvent.pointerDown(screen.getByTestId('a'), pointer(20, 20));
    act(() => resultRef.current?.cancel());
    fireEvent.pointerUp(screen.getByTestId('a'), pointer(20, 20));
    expect(ids()).toBe('a,b');
  });

  it('drops the press when it is disabled before the release', () => {
    const { rerender } = render(<Board initialSelected={['a', 'b']} />);
    fireEvent.pointerDown(screen.getByTestId('a'), pointer(20, 20));
    rerender(<Board initialSelected={['a', 'b']} disabled />);
    fireEvent.pointerUp(screen.getByTestId('a'), pointer(20, 20));
    expect(ids()).toBe('a,b');
  });

  it('drops the press when it unmounts before the release', () => {
    const onChange = vi.fn();
    const { unmount } = render(<Board initialSelected={['a', 'b']} onChange={onChange} />);
    fireEvent.pointerDown(screen.getByTestId('a'), pointer(20, 20));
    unmount();
    fireEvent.pointerUp(window, pointer(20, 20));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('selects the member even when a handler stops the pointerup', async () => {
    render(
      <Board
        initialSelected={['a', 'b']}
        itemChildren={<i className="stop" onPointerUp={event => event.stopPropagation()} />}
      />
    );
    const child = screen.getByTestId('b').querySelector('.stop') as HTMLElement;
    click(child, 110, 20);
    await act(() => new Promise<void>(resolve => setTimeout(resolve)));
    expect(ids()).toBe('b');
  });

  it('selects the member after the handlers of the same pointerup have run', () => {
    const calls: string[] = [];
    render(
      <Board
        initialSelected={['a', 'b']}
        onChange={() => calls.push('change')}
        itemChildren={<i className="inner" onPointerUp={() => calls.push('up')} />}
      />
    );
    click(screen.getByTestId('a').querySelector('.inner') as HTMLElement, 20, 20);
    expect(calls).toEqual(['up', 'change']);
  });
});

const overlay = (children?: ReactNode) => (
  <div data-testid="overlay" data-frameable="move">
    <span data-testid="handle" data-frameable="resize" />
    {children}
  </div>
);

describe('useSelection click through a move overlay', () => {
  it('selects the item under the pointer and keeps the selection until the release', () => {
    render(<Board initialSelected={['a', 'b']}>{overlay()}</Board>);
    fireEvent.pointerDown(screen.getByTestId('overlay'), pointer(120, 30));
    expect(ids()).toBe('a,b');
    fireEvent.pointerUp(screen.getByTestId('overlay'), pointer(120, 30));
    expect(ids()).toBe('b');
  });

  it('keeps the selection when the overlay is dragged', () => {
    render(<Board initialSelected={['a', 'b']}>{overlay()}</Board>);
    const target = screen.getByTestId('overlay');
    fireEvent.pointerDown(target, pointer(120, 30));
    fireEvent.pointerMove(target, pointer(160, 30));
    fireEvent.pointerUp(target, pointer(160, 30));
    expect(ids()).toBe('a,b');
  });

  it('keeps the selection when no item is under the pointer', () => {
    render(<Board initialSelected={['a', 'b']}>{overlay()}</Board>);
    click(screen.getByTestId('overlay'), 75, 30);
    expect(ids()).toBe('a,b');
  });

  it('goes through a disabled Transformer, like a click without it', () => {
    const { container } = render(
      <Board initialSelected={['a', 'b']}>
        <Transformer
          frame={{ x: 0, y: 0, width: 200, height: 60, rotation: 0 }}
          onChange={vi.fn()}
          disabled
        />
      </Board>
    );
    const box = container.querySelector('.frameable-transformer')!;
    click(box, 120, 30);
    expect(ids()).toBe('b');
    click(box, 120, 30);
    expect(ids()).toBe('b');
    click(box, 75, 30);
    expect(ids()).toBe('');
  });

  it('picks the topmost of the overlapping items', () => {
    const boardItems = [square('a', 0, 0), square('b', 20, 0), square('c', 200, 200)];
    render(
      <Board boardItems={boardItems} initialSelected={['a', 'c']}>
        {overlay()}
      </Board>
    );
    click(screen.getByTestId('overlay'), 30, 20);
    expect(ids()).toBe('b');
  });

  it('respects the rotation of the items', () => {
    const boardItems = [square('a', 100, 100, 45), square('b', 300, 100)];
    const tree = (
      <Board boardItems={boardItems} initialSelected={['a', 'b']}>
        {overlay()}
      </Board>
    );
    render(tree);
    click(screen.getByTestId('overlay'), 102, 102);
    expect(ids()).toBe('a,b');
    click(screen.getByTestId('overlay'), 120, 94);
    expect(ids()).toBe('a');
  });

  it('hit-tests through the viewport', () => {
    render(
      <Board initialSelected={['a', 'b']} viewport={{ zoom: 2, pan: { x: 5, y: 0 } }}>
        {overlay()}
      </Board>
    );
    click(screen.getByTestId('overlay'), 245, 60);
    expect(ids()).toBe('b');
  });

  it.each([
    ['a resize handle', () => click(screen.getByTestId('handle'), 120, 30)],
    ['an interactive child', () => click(screen.getByTestId('tool'), 120, 30)],
    ['Shift', () => click(screen.getByTestId('overlay'), 120, 30, { shiftKey: true })],
    ['the secondary button', () => click(screen.getByTestId('overlay'), 120, 30, { button: 2 })],
  ])('keeps the selection for %s', (_, press) => {
    render(<Board initialSelected={['a', 'b']}>{overlay(<button data-testid="tool" />)}</Board>);
    press();
    expect(ids()).toBe('a,b');
  });

  it('leaves a move element inside an item to that item', () => {
    render(
      <Board
        initialSelected={['a', 'b']}
        itemChildren={<i className="grip" data-frameable="move" />}
      />
    );
    click(screen.getByTestId('a').querySelector('.grip') as HTMLElement, 120, 30);
    expect(ids()).toBe('a');
  });

  it('does not hit-test a press that an item opted out of', () => {
    render(
      <Board
        initialSelected={['a', 'b']}
        itemProps={{ onPointerDownCapture: event => event.preventDefault() }}
        itemChildren={<i className="grip" data-frameable="move" />}
      />
    );
    click(screen.getByTestId('a').querySelector('.grip') as HTMLElement, 120, 30);
    expect(ids()).toBe('a,b');
  });

  it('keeps a single selection when the click lands on another item', () => {
    render(<Board initialSelected={['a']}>{overlay()}</Board>);
    click(screen.getByTestId('overlay'), 120, 30);
    expect(ids()).toBe('a');
  });

  it('runs the user capture handler first and respects preventDefault', () => {
    const onPointerDownCapture = vi.fn(event => event.preventDefault());
    render(
      <Board initialSelected={['a', 'b']} surfaceProps={{ onPointerDownCapture }}>
        {overlay()}
      </Board>
    );
    click(screen.getByTestId('overlay'), 120, 30);
    expect(onPointerDownCapture).toHaveBeenCalledTimes(1);
    expect(ids()).toBe('a,b');
  });

  function GroupBoard({ onTransaction }: { onTransaction: (t: GroupTransaction) => void }) {
    const [selected, setSelected] = useState(['a', 'b']);
    const [current, setCurrent] = useState(items);
    const selection = useSelection({
      items: current,
      selected,
      onChange: setSelected,
      getFrame: item => item.frame,
    });
    const group = useGroup({
      items: current.filter(item => selected.includes(item.id)),
      getFrame: item => item.frame,
      onTransaction,
      onChange: updates =>
        setCurrent(previous =>
          previous.map(item => updates.find(update => update.id === item.id) ?? item)
        ),
    });
    return (
      <div {...selection.getSurfaceProps()}>
        {current.map(item => (
          <div key={item.id} {...selection.getItemProps(item)} />
        ))}
        <Transformer {...group.getTransformerProps()} />
        <output data-testid="ids">{selected.join()}</output>
        <output data-testid="x">{current.map(item => item.frame.x).join()}</output>
      </div>
    );
  }

  it('works with a draggable group Transformer, for a click and for a drag', () => {
    const onTransaction = vi.fn<(t: GroupTransaction) => void>();
    const { container } = render(<GroupBoard onTransaction={onTransaction} />);
    const box = container.querySelector('.frameable-transformer') as HTMLElement;
    fireEvent.pointerDown(box, pointer(120, 30));
    fireEvent.pointerMove(box, pointer(140, 30));
    fireEvent.pointerUp(box, pointer(140, 30));
    expect(ids()).toBe('a,b');
    expect(screen.getByTestId('x').textContent).toBe('30,120,10');
    onTransaction.mockClear();
    click(box, 140, 30);
    expect(ids()).toBe('b');
    expect(onTransaction.mock.calls.map(([t]) => t.phase)).not.toContain('cancel');
  });
});

function fakeSurface(element: HTMLElement | null = null) {
  let matrix: Matrix = identity;
  const listeners = new Set<() => void>();
  const handle: SurfaceHandle = {
    getMatrix: vi.fn(() => matrix),
    element: () => element,
    invalidate: () => listeners.forEach(listener => listener()),
    subscribe: listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return {
    ref: { current: handle },
    listeners,
    shift: (next: Matrix) => {
      matrix = next;
      act(() => handle.invalidate());
    },
  };
}

describe('useSelection while the layout changes', () => {
  it('extends a live marquee when the surface scrolls under a still pointer', async () => {
    const surface = fakeSurface();
    const onTransaction = vi.fn<(t: SelectionTransaction) => void>();
    render(<Board surface={surface.ref} onTransaction={onTransaction} />);
    const element = screen.getByTestId('surface');
    fireEvent.pointerDown(element, pointer(0, 0));
    fireEvent.pointerMove(element, pointer(60, 60));
    await nextFrame();
    expect(ids()).toBe('a');
    surface.shift(translation(0, -50));
    await nextFrame();
    expect(ids()).toBe('a,c');
    expect(onTransaction.mock.lastCall?.[0].marquee).toEqual({
      x: 0,
      y: 0,
      width: 60,
      height: 110,
      rotation: 0,
    });
    fireEvent.pointerUp(element, pointer(60, 60));
    expect(ids()).toBe('a,c');
  });

  it('does not open a marquee when the layout changes before the drag threshold', async () => {
    const surface = fakeSurface();
    render(<Board initialSelected={['b']} surface={surface.ref} />);
    fireEvent.pointerDown(screen.getByTestId('surface'), pointer(0, 0));
    surface.shift(translation(0, -200));
    await nextFrame();
    expect(screen.getByTestId('marquee').textContent).toBe('hidden');
    expect(ids()).toBe('b');
  });

  it.each<[string, (view: ReturnType<typeof render>) => void]>([
    ['release', () => fireEvent.pointerUp(screen.getByTestId('surface'), pointer(60, 60))],
    ['Escape', () => fireEvent.keyDown(window, { key: 'Escape' })],
    ['pointercancel', () => fireEvent.pointerCancel(screen.getByTestId('surface'), pointer(0, 0))],
    ['disable', view => view.rerender(<Board disabled />)],
    ['unmount', view => view.unmount()],
  ])('stops listening to the surface on %s', (_, stop) => {
    const surface = fakeSurface();
    const view = render(<Board surface={surface.ref} />);
    expect(surface.listeners.size).toBe(0);
    fireEvent.pointerDown(screen.getByTestId('surface'), pointer(0, 0));
    fireEvent.pointerMove(screen.getByTestId('surface'), pointer(60, 60));
    expect(surface.listeners.size).toBe(1);
    stop(view);
    expect(surface.listeners.size).toBe(0);
  });

  it('watches its own element when there is no surface handle', async () => {
    render(<Board />);
    const element = screen.getByTestId('surface');
    fireEvent.pointerDown(element, pointer(0, 0));
    fireEvent.pointerMove(element, pointer(60, 60));
    await nextFrame();
    expect(ids()).toBe('a');
    element.scrollTop = 50;
    fireEvent.scroll(element);
    await nextFrame();
    expect(ids()).toBe('a,c');
  });

  it('follows its own viewport option', async () => {
    const { rerender } = render(<Board viewport={{ zoom: 1 }} />);
    const element = screen.getByTestId('surface');
    fireEvent.pointerDown(element, pointer(0, 0));
    fireEvent.pointerMove(element, pointer(60, 60));
    await nextFrame();
    expect(ids()).toBe('a');
    rerender(<Board viewport={{ zoom: 0.5 }} />);
    await nextFrame();
    expect(ids()).toBe('a,b,c');
  });

  it('follows the zoom of a Surface', async () => {
    const tree = (viewport: Viewport) => (
      <Surface viewport={viewport}>
        <Board />
      </Surface>
    );
    const { rerender } = render(tree({ zoom: 1 }));
    const element = screen.getByTestId('surface');
    fireEvent.pointerDown(element, pointer(0, 0));
    fireEvent.pointerMove(element, pointer(60, 60));
    await nextFrame();
    expect(ids()).toBe('a');
    rerender(tree({ zoom: 0.5 }));
    await nextFrame();
    expect(ids()).toBe('a,b,c');
  });
});

describe('useSelection cancel', () => {
  it('restores the selection of a live marquee and reports it', async () => {
    const resultRef = createRef<UseSelectionResult<Item>>();
    const onTransaction = vi.fn();
    render(<Board initialSelected={['c']} resultRef={resultRef} onTransaction={onTransaction} />);
    const element = screen.getByTestId('surface');
    fireEvent.pointerDown(element, pointer(0, 0));
    fireEvent.pointerMove(element, pointer(120, 60));
    await nextFrame();
    expect(ids()).toBe('a,b');
    act(() => resultRef.current?.cancel());
    expect(ids()).toBe('c');
    expect(screen.getByTestId('marquee').textContent).toBe('hidden');
    fireEvent.pointerUp(element, pointer(120, 60));
    expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'cancel']);
  });

  it('is stable and does nothing when idle', () => {
    const resultRef = createRef<UseSelectionResult<Item>>();
    const onChange = vi.fn();
    const onTransaction = vi.fn();
    const props = { resultRef, onChange, onTransaction };
    const { rerender } = render(<Board {...props} />);
    const { cancel } = resultRef.current as UseSelectionResult<Item>;
    act(() => cancel());
    rerender(<Board {...props} dragThreshold={8} />);
    expect(resultRef.current?.cancel).toBe(cancel);
    expect(onChange).not.toHaveBeenCalled();
    expect(onTransaction).not.toHaveBeenCalled();
  });
});

describe('useSelection keyboard', () => {
  it('selects from the surface next to the handlers of the app', () => {
    const onKeyDown = vi.fn();
    const state = {} as { sel: UseSelectionResult<Item>; selected: string[] };
    function Canvas() {
      const [selected, setSelected] = useState<string[]>([]);
      const sel = useSelection({
        items,
        selected,
        onChange: setSelected,
        getFrame: item => item.frame,
      });
      Object.assign(state, { sel, selected });
      return (
        <div data-testid="surface" {...sel.getSurfaceProps({ onKeyDown })}>
          {items.map(item => (
            <div key={item.id} data-testid={item.id} {...sel.getItemProps(item)} />
          ))}
        </div>
      );
    }
    render(<Canvas />);
    const surface = screen.getByTestId('surface');
    expect(surface.tabIndex).toBe(-1);
    expect(state.sel.getSurfaceProps({ tabIndex: 0 }).tabIndex).toBe(0);
    fireEvent.keyDown(screen.getByTestId('b'), { key: ' ' });
    fireEvent.keyUp(screen.getByTestId('b'), { key: ' ' });
    expect(state.selected).toEqual(['b']);
    fireEvent.keyDown(surface, { key: 'a', metaKey: true });
    expect(state.selected).toEqual(['a', 'b', 'c']);
    fireEvent.keyDown(surface, { key: 'Escape' });
    expect(state.selected).toEqual([]);
    act(() => state.sel.selectAll());
    expect(state.selected).toEqual(['a', 'b', 'c']);
    expect(onKeyDown).toHaveBeenCalledTimes(3);
  });
});

it('measures with its own viewport inside a Surface that has none', async () => {
  function Canvas() {
    const [selected, setSelected] = useState<string[]>([]);
    const { getSurfaceProps } = useSelection({
      items: [{ id: 'far' }],
      selected,
      onChange: setSelected,
      getFrame: () => ({ x: 100, y: 100, width: 10, height: 10, rotation: 0 }),
      viewport: { zoom: 2 },
    });
    return (
      <Surface {...getSurfaceProps()} data-testid="zoomed">
        <output>{selected.join() || 'none'}</output>
      </Surface>
    );
  }
  render(<Canvas />);
  const surface = screen.getByTestId('zoomed');
  fireEvent.pointerDown(surface, pointer(10, 10));
  fireEvent.pointerMove(surface, pointer(150, 150));
  await nextFrame();
  expect(screen.getByText('none')).not.toBeNull();
  fireEvent.pointerUp(surface, pointer(205, 205));
  expect(screen.getByText('far')).not.toBeNull();
});
