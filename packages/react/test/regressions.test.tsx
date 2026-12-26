import { act, fireEvent, render, screen } from '@testing-library/react';
import { useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  Surface,
  snapToFrames,
  snapToGrid,
  useDraw,
  useFrame,
  useGroup,
  usePinch,
  useSelection,
  useSortable,
} from '../src';
import type {
  Frame,
  GroupTransaction,
  SurfaceHandle,
  Transaction,
  UseFrameOptions,
  UseFrameResult,
} from '../src';

beforeAll(() => {
  HTMLElement.prototype.setPointerCapture = () => undefined;
  HTMLElement.prototype.releasePointerCapture = () => undefined;
});

afterEach(() => vi.restoreAllMocks());

const start: Frame = { x: 10, y: 10, width: 40, height: 40, rotation: 0 };
const viewport = { zoom: 1, pan: { x: 0, y: 0 } };

const mouse = (clientX: number, clientY: number, extra: object = {}) => ({
  pointerId: 1,
  pointerType: 'mouse',
  isPrimary: true,
  button: 0,
  buttons: 1,
  clientX,
  clientY,
  ...extra,
});

const released = { buttons: 0 };

const nextFrame = () =>
  act(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));

describe('useFrame', () => {
  let live = start;
  let box: UseFrameResult;
  const phases: string[] = [];

  function Box({
    initial = start,
    onTransaction,
    ...options
  }: Partial<UseFrameOptions> & { initial?: Frame }) {
    const [frame, setFrame] = useState(initial);
    live = frame;
    box = useFrame({
      ...options,
      frame,
      onChange: setFrame,
      onTransaction: transaction => {
        phases.push(`${transaction.kind}:${transaction.phase}`);
        onTransaction?.(transaction);
      },
    });
    return (
      <div data-testid="box" {...box.getDragProps()} {...box.getKeyboardProps()}>
        {!box.isActive && <span data-testid="handle" {...box.getHandleProps('e')} />}
        {createPortal(<div data-testid="menu">Delete</div>, document.body)}
      </div>
    );
  }

  const setup = (props: Partial<UseFrameOptions> & { initial?: Frame } = {}) => {
    phases.length = 0;
    render(
      <Surface viewport={viewport}>
        <Box {...props} />
      </Surface>
    );
    return screen.getByTestId('box');
  };

  it('keeps following the pointer when the pressed handle unmounts', async () => {
    const element = setup();
    fireEvent.pointerDown(screen.getByTestId('handle'), mouse(50, 30));
    fireEvent.pointerMove(document.body, mouse(60, 30));
    expect(screen.queryByTestId('handle')).toBeNull();
    fireEvent.pointerMove(document.body, mouse(80, 30));
    await nextFrame();
    fireEvent.pointerUp(document.body, mouse(80, 30, released));
    expect(live.width).toBe(70);
    expect(box.isActive).toBe(false);
    expect(phases).toEqual(['resize:start', 'resize:update', 'resize:end']);
    fireEvent.pointerDown(element, mouse(20, 20));
    fireEvent.pointerUp(element, mouse(40, 20, released));
    expect(live).toMatchObject({ x: 30, width: 70 });
  });

  it('ends when the mouse comes back without a button held', async () => {
    const element = setup();
    fireEvent.pointerDown(element, mouse(20, 20));
    fireEvent.pointerMove(element, mouse(50, 20));
    await nextFrame();
    fireEvent.pointerMove(element, mouse(200, 200, released));
    expect(live).toMatchObject({ x: 40, y: 10 });
    expect(phases.at(-1)).toBe('move:end');
  });

  it('starts again after a touch whose release was lost', () => {
    const element = setup();
    fireEvent.pointerDown(element, mouse(20, 20, { pointerType: 'touch', pointerId: 7 }));
    fireEvent.pointerMove(element, mouse(24, 20, { pointerType: 'touch', pointerId: 7 }));
    fireEvent.pointerDown(element, mouse(20, 20, { pointerType: 'touch', pointerId: 8 }));
    fireEvent.pointerUp(element, mouse(40, 20, { pointerType: 'touch', pointerId: 8 }));
    expect(live.x).toBe(34);
    expect(phases).toEqual(['move:start', 'move:end', 'move:start', 'move:end']);
  });

  it('works when the browser refuses the pointer capture', () => {
    const element = setup();
    vi.spyOn(HTMLElement.prototype, 'setPointerCapture').mockImplementation(() => {
      throw new DOMException('', 'NotFoundError');
    });
    fireEvent.pointerDown(element, mouse(20, 20));
    fireEvent.pointerUp(element, mouse(40, 20, released));
    expect(live.x).toBe(30);
  });

  it.each([
    ['frames', snapToFrames([{ ...start, x: 300, y: 13 }])],
    ['a grid', snapToGrid({ x: 0, y: 8 })],
  ])('holds the axis of Shift against %s', (_, snap) => {
    const element = setup({ snap });
    fireEvent.pointerDown(element, mouse(20, 20, { shiftKey: true }));
    fireEvent.pointerUp(element, mouse(70, 21, { shiftKey: true, ...released }));
    expect(live).toMatchObject({ x: 60, y: 10 });
  });

  it.each([
    [0, 41, 40],
    [30, 41, 40],
    [90, 41, 40],
    [180, 41, 40],
  ])('Alt and the right arrow widen a frame turned %s degrees', (rotation, width, height) => {
    const element = setup({ initial: { ...start, rotation } });
    fireEvent.keyDown(element, { key: 'ArrowRight', altKey: true });
    expect(live.width).toBeCloseTo(width, 9);
    expect(live.height).toBeCloseTo(height, 9);
  });

  it('changes the released frame from the end of a drag', async () => {
    const element = setup({
      onTransaction: ({ phase, source, frame }: Transaction) => {
        if (phase === 'end' && source === 'pointer')
          box.transform({ x: Math.round(frame.x / 10) * 10 });
      },
    });
    fireEvent.pointerDown(element, mouse(20, 20));
    fireEvent.pointerMove(element, mouse(50, 40));
    await nextFrame();
    fireEvent.pointerUp(element, mouse(67, 80, released));
    expect(live).toMatchObject({ x: 60, y: 70 });
  });

  it('adds up two changes made at once', () => {
    setup();
    act(() => {
      box.transform({ x: 40 });
      box.transform({ y: 70 });
    });
    expect(live).toMatchObject({ x: 40, y: 70 });
  });

  it('ignores presses inside a portal', () => {
    setup();
    expect(fireEvent.pointerDown(screen.getByTestId('menu'), mouse(300, 300))).toBe(true);
    expect(phases).toEqual([]);
  });
});

describe('an editor', () => {
  type Item = { id: string; frame: Frame };
  const items: Item[] = ['a', 'b', 'c'].map((id, index) => ({
    id,
    frame: { ...start, x: 10 + index * 100 },
  }));
  let current = items;
  let selection: string[] = [];
  const onDraw = vi.fn<(frame: Frame) => void>();

  function Layer({
    item,
    group,
    onChange,
    ...props
  }: {
    item: Item;
    group: ReturnType<typeof useGroup> | null;
    onChange: (frame: Frame) => void;
  }) {
    const own = useFrame({ frame: item.frame, onChange });
    return (
      <div data-testid={item.id} {...props} {...(group ?? own).getDragProps()}>
        <button data-testid={`${item.id}-button`} />
      </div>
    );
  }

  function Editor({ drawing = false, initial = ['a', 'b', 'c'] }) {
    const surface = useRef<SurfaceHandle>(null);
    const [list, setList] = useState(items);
    const [selected, setSelected] = useState(initial);
    current = list;
    selection = selected;
    const place = (id: string, frame: Frame) =>
      setList(previous => previous.map(item => (item.id === id ? { ...item, frame } : item)));
    const sel = useSelection({
      items: list,
      selected,
      onChange: ids => flushSync(() => setSelected(ids)),
      getFrame: item => item.frame,
      surface,
    });
    const draw = useDraw({ disabled: !drawing, onDraw, surface });
    const group = useGroup({
      items: list.filter(({ id }) => selected.includes(id)),
      getFrame: item => item.frame,
      onChange: updates => updates.forEach(({ id, frame }) => place(id, frame)),
      surface,
    });
    return (
      <Surface
        ref={surface}
        viewport={viewport}
        data-testid="surface"
        {...sel.getSurfaceProps(draw.getDrawProps())}
      >
        {list.map(item => (
          <Layer
            key={item.id}
            {...sel.getItemProps(item)}
            item={item}
            group={selected.length > 1 && selected.includes(item.id) ? group : null}
            onChange={frame => place(item.id, frame)}
          />
        ))}
        <button data-testid="toolbar" />
        {createPortal(<div data-testid="menu">Copy</div>, document.body)}
        <output data-testid="marquee">{sel.marquee ? 'visible' : 'hidden'}</output>
      </Surface>
    );
  }

  const xs = () => current.map(({ frame }) => frame.x);

  afterEach(() => onDraw.mockClear());

  it('moves the whole selection along one axis with Shift', async () => {
    render(<Editor />);
    const a = screen.getByTestId('a');
    fireEvent.pointerDown(a, mouse(20, 20, { shiftKey: true }));
    fireEvent.pointerMove(a, mouse(60, 25, { shiftKey: true }));
    await nextFrame();
    fireEvent.pointerUp(a, mouse(60, 25, { shiftKey: true, ...released }));
    await nextFrame();
    expect(selection).toEqual(['a', 'b', 'c']);
    expect(xs()).toEqual([50, 150, 250]);
    expect(current.every(({ frame }) => frame.y === 10)).toBe(true);
  });

  it('keeps the selection and the focus on a press inside a portal', () => {
    render(<Editor initial={['a']} />);
    const menu = screen.getByTestId('menu');
    fireEvent.pointerDown(menu, mouse(300, 300));
    fireEvent.pointerUp(menu, mouse(300, 300, released));
    fireEvent.keyDown(menu, { key: 'a', ctrlKey: true });
    expect(selection).toEqual(['a']);
    expect(document.activeElement).toBe(document.body);
  });

  it('ends a marquee whose release was lost', async () => {
    render(<Editor />);
    const surface = screen.getByTestId('surface');
    fireEvent.pointerDown(surface, mouse(0, 0));
    fireEvent.pointerMove(surface, mouse(60, 60));
    await nextFrame();
    expect(screen.getByTestId('marquee').textContent).toBe('visible');
    fireEvent.pointerMove(surface, mouse(500, 500, released));
    expect(screen.getByTestId('marquee').textContent).toBe('hidden');
    expect(selection).toEqual(['a']);
  });

  it('ends a press on the background released outside the surface', () => {
    render(<Editor />);
    fireEvent.pointerDown(screen.getByTestId('surface'), mouse(400, 400));
    fireEvent.pointerUp(document.body, mouse(400, 400, released));
    expect(selection).toEqual([]);
  });

  it('leaves the selection to the context menu of Ctrl and a click on a Mac', () => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel');
    render(<Editor />);
    const surface = screen.getByTestId('surface');
    fireEvent.pointerDown(surface, mouse(400, 400, { ctrlKey: true }));
    fireEvent.pointerUp(surface, mouse(400, 400, { ctrlKey: true, ...released }));
    expect(selection).toEqual(['a', 'b', 'c']);
  });

  it('treats Ctrl and a click as a click elsewhere', () => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue('Win32');
    render(<Editor />);
    const surface = screen.getByTestId('surface');
    fireEvent.pointerDown(surface, mouse(400, 400, { ctrlKey: true }));
    fireEvent.pointerUp(surface, mouse(400, 400, { ctrlKey: true, ...released }));
    expect(selection).toEqual([]);
  });

  it('draws over the controls of a layer but not over those of the surface', () => {
    render(<Editor drawing />);
    const drawFrom = (id: string) => {
      const element = screen.getByTestId(id);
      fireEvent.pointerDown(element, mouse(200, 200));
      fireEvent.pointerUp(element, mouse(260, 260, released));
    };
    drawFrom('toolbar');
    expect(onDraw).not.toHaveBeenCalled();
    drawFrom('a-button');
    expect(onDraw).toHaveBeenCalledOnce();
  });
});

describe('useGroup', () => {
  type Item = { id: string; frame: Frame };

  it('keeps one way of scaling during the resize of a turned group', async () => {
    let list: Item[] = [
      { id: 'a', frame: { x: 0, y: 0, width: 100, height: 60, rotation: 0 } },
      { id: 'b', frame: { x: 150, y: 60, width: 80, height: 30, rotation: 90 } },
    ];
    let group: ReturnType<typeof useGroup> | null = null;
    function Board() {
      const [state, setState] = useState(list);
      list = state;
      group = useGroup({
        items: state,
        getFrame: item => item.frame,
        onChange: updates => setState(updates),
      });
      return <span data-testid="handle" {...group.getHandleProps('e')} />;
    }
    render(
      <Surface viewport={viewport}>
        <Board />
      </Surface>
    );
    const frame = () => (group as ReturnType<typeof useGroup> | null)?.frame ?? start;
    act(() => group?.transform({ rotation: 15 }));
    const { height, width } = frame();
    const handle = screen.getByTestId('handle');
    fireEvent.pointerDown(handle, mouse(0, 0));
    for (const distance of [20, 40, 60, 80, 100]) {
      fireEvent.pointerMove(handle, mouse(distance, 0));
      await nextFrame();
      expect(frame().height).toBeCloseTo(height, 6);
    }
    fireEvent.pointerUp(handle, mouse(100, 0, released));
    expect(frame().height).toBeCloseTo(height, 6);
    expect(frame().width).toBeGreaterThan(width + 90);
  });

  const touch = (pointerId: number, x: number, y: number) =>
    mouse(x, y, { pointerId, pointerType: 'touch', isPrimary: pointerId === 1 });

  function pinchBoard(initial: Item[]) {
    let list = initial;
    const onTransaction = vi.fn<(transaction: GroupTransaction) => void>();
    function Board() {
      const surface = useRef<SurfaceHandle>(null);
      const [state, setState] = useState(initial);
      list = state;
      const [first] = state as [Item];
      const own = useFrame({
        frame: first.frame,
        onChange: frame =>
          setState(previous =>
            previous.map(item => (item.id === first.id ? { ...item, frame } : item))
          ),
        surface,
      });
      const group = useGroup({
        items: state,
        getFrame: item => item.frame,
        onChange: updates => setState(updates),
        onTransaction,
        surface,
      });
      const pinch = usePinch({ ...group.getPinchOptions(), surface, controller: [group, own] });
      return (
        <Surface ref={surface} viewport={viewport} {...pinch.getPinchProps()}>
          <div data-testid="item" {...own.getDragProps()} />
        </Surface>
      );
    }
    render(<Board />);
    return { element: screen.getByTestId('item'), list: () => list, onTransaction };
  }

  it.each([
    ['mirrored', { flipX: true }],
    ['skewed', { skewX: 20 }],
  ])('gives a %s item back when a pinch is cancelled', async (_, fields) => {
    const item = { id: 'a', frame: { ...start, x: 100, y: 100, ...fields } };
    const { element, list, onTransaction } = pinchBoard([item]);
    fireEvent.pointerDown(element, touch(1, 110, 110));
    fireEvent.pointerDown(element, touch(2, 130, 130));
    fireEvent.pointerMove(element, touch(2, 160, 160));
    await nextFrame();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(list()[0]?.frame).toMatchObject(item.frame);
    expect(onTransaction.mock.calls[0]?.[0].members[0]?.initial).toMatchObject(fields);
  });

  it('puts back the member that was being dragged and pinches the group from there', async () => {
    const { element, list } = pinchBoard([
      { id: 'a', frame: { ...start, x: 100, y: 100 } },
      { id: 'b', frame: { ...start, x: 300, y: 300, width: 80, height: 20 } },
    ]);
    fireEvent.pointerDown(element, touch(1, 110, 110));
    fireEvent.pointerMove(element, touch(1, 140, 110));
    await nextFrame();
    fireEvent.pointerDown(element, touch(2, 170, 130));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(list().map(({ frame }) => [frame.x, frame.y, frame.width, frame.height])).toEqual([
      [100, 100, 40, 40],
      [300, 300, 80, 20],
    ]);
  });
});

describe('useSortable', () => {
  it('gives the keys back when the lifted item leaves the page', async () => {
    type Card = { id: string };
    let lists: { id: string; items: readonly Card[] }[] = [
      { id: 'todo', items: [{ id: 'a' }, { id: 'b' }] },
      { id: 'done', items: [{ id: 'c' }] },
    ];
    function Board() {
      const [state, setState] = useState(lists);
      lists = state;
      const sort = useSortable({
        lists: state.map((list, index) => ({
          ...list,
          frame: { x: index * 200, y: 0, width: 100, height: 300, rotation: 0 },
        })),
        getFrame: card => {
          const column = state.findIndex(({ items }) => items.some(({ id }) => id === card.id));
          const row = state[column]?.items.findIndex(({ id }) => id === card.id) ?? 0;
          return { x: column * 200, y: row * 50, width: 100, height: 40, rotation: 0 };
        },
        onChange: setState,
      });
      return (
        <>
          {state[0]?.items.map(card => (
            <div key={card.id} data-testid={card.id} {...sort.getItemProps(card)} />
          ))}
          <input data-testid="search" />
        </>
      );
    }
    render(<Board />);
    const card = screen.getByTestId('a');
    act(() => card.focus());
    fireEvent.keyDown(card, { key: 'Enter' });
    fireEvent.keyDown(card, { key: 'ArrowRight' });
    await nextFrame();
    const search = screen.getByTestId('search');
    act(() => search.focus());
    const moved = lists;
    expect(fireEvent.keyDown(search, { key: 'ArrowLeft' })).toBe(true);
    expect(lists).toBe(moved);
  });
});
