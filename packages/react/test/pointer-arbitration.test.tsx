import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { createRef, useImperativeHandle, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import {
  Surface,
  Transformer,
  useFrame,
  useGroup,
  useHistory,
  usePinch,
  useSelection,
  useSortable,
  useViewport,
  useWarp,
} from '../src';
import type { AnyTransaction, Frame, SurfaceHandle, Viewport, Warp } from '../src';

beforeAll(() => {
  HTMLElement.prototype.setPointerCapture = () => undefined;
  HTMLElement.prototype.releasePointerCapture = () => undefined;
});

const frameAt = (x: number, extra: Partial<Frame> = {}): Frame => ({
  x,
  y: 0,
  width: 100,
  height: 100,
  rotation: 0,
  ...extra,
});
const finger = (pointerId: number, clientX: number, clientY = 50) => ({
  pointerId,
  pointerType: 'touch',
  isPrimary: pointerId === 1,
  button: 0,
  buttons: 1,
  clientX,
  clientY,
});
const nextFrame = () =>
  act(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));

const log: string[] = [];
const record = (transaction: AnyTransaction) =>
  log.push(`${transaction.kind} ${transaction.phase}`);
type Snapshot = { frames: Record<string, Frame>; warp: Warp; viewport: Viewport };
const latestRef = createRef<Snapshot>();
const latest = () => latestRef.current as Snapshot;

beforeEach(() => {
  log.length = 0;
});

function Box({ id, frame, onChange }: { id: string; frame: Frame; onChange: (f: Frame) => void }) {
  const box = useFrame({ frame, onChange, onTransaction: record });
  return <div data-testid={id} {...box.getDragProps()} />;
}

function Editor({ target = 'a', pinching = true, first = frameAt(0) }) {
  const surface = useRef<SurfaceHandle>(null);
  const [items, setItems] = useState<Record<string, Frame>>({ a: first, b: frameAt(300) });
  const [warp, setWarp] = useState<Warp>({});
  const [viewport, setViewport] = useState({ zoom: 1, pan: { x: 0, y: 0 } });
  const [lists, setLists] = useState([{ id: 'list', items: [{ id: 'x' }, { id: 'y' }] }]);
  useImperativeHandle(latestRef, () => ({ frames: items, warp, viewport }));
  const change = (id: string) => (frame: Frame) => setItems(all => ({ ...all, [id]: frame }));
  const list = Object.entries(items).map(([id, frame]) => ({ id, frame }));
  const group = useGroup({
    items: list.filter(({ id }) => target.includes(id)),
    getFrame: item => item.frame,
    onChange: updates => updates.forEach(({ id, frame }) => change(id)(frame)),
    onTransaction: record,
    surface,
  });
  const pinch = usePinch({ ...group.getPinchOptions(), surface, disabled: !pinching });
  const sel = useSelection({
    items: list,
    selected: ['a', 'b'],
    getFrame: item => item.frame,
    onChange: () => undefined,
    onTransaction: record,
    surface,
  });
  const corner = useWarp({
    frame: items['a'] ?? first,
    warp,
    onChange: setWarp,
    onTransaction: record,
    surface,
  });
  const sort = useSortable({
    lists,
    getFrame: ({ id }) => frameAt(600, { y: id === 'x' ? 0 : 110 }),
    onChange: next => setLists(next.map(({ id, items: cards }) => ({ id, items: [...cards] }))),
    onTransaction: record,
    surface,
  });
  useViewport({ viewport, onChange: setViewport, surface });
  return (
    <Surface
      ref={surface}
      viewport={viewport}
      data-testid="surface"
      {...sel.getSurfaceProps(pinch.getPinchProps())}
    >
      {list.map(({ id, frame }) => (
        <Box key={id} id={id} frame={frame} onChange={change(id)} />
      ))}
      <div data-testid="corner" {...corner.getCornerProps('se')} />
      <div data-testid="card" {...sort.getItemProps({ id: 'x' })} />
    </Surface>
  );
}

async function dragThenSecondFinger(testId: string, distance = 30) {
  const element = screen.getByTestId(testId);
  fireEvent.pointerDown(element, finger(1, 50));
  fireEvent.pointerMove(element, finger(1, 50 + distance));
  await nextFrame();
  fireEvent.pointerDown(element, finger(2, 150 + distance));
  return element;
}

it('continues the drag of the pinched frame without naming its controller', async () => {
  render(<Editor />);
  const element = await dragThenSecondFinger('a');
  expect(log).toEqual(['move start', 'move update', 'move cancel', 'pinch start']);
  expect(latest().frames['a']).toEqual(frameAt(30));
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(latest().frames['a']).toEqual(frameAt(0));
  fireEvent.pointerUp(element, finger(2, 180));
  fireEvent.pointerUp(element, finger(1, 80));
});

it.each([
  ['another frame', 'b', 'a', 'move'],
  ['one member of the group', 'a', 'ab', 'move'],
  ['a sortable card', 'card', 'a', 'sort'],
  ['a warp corner', 'corner', 'a', 'warp'],
  ['a marquee', 'surface', 'a', 'select'],
])('puts %s back and pinches from there', async (_, testId, target, kind) => {
  render(<Editor target={target} />);
  const before = { ...latest().frames };
  const element = await dragThenSecondFinger(testId, 80);
  expect(log.at(-1)).toBe(`${kind} cancel`);
  expect(latest().frames).toEqual(before);
  expect(latest().warp).toEqual({});
  fireEvent.pointerMove(element, finger(2, 330));
  await nextFrame();
  expect(log.slice(-2)).toEqual(['pinch start', 'pinch update']);
  const { width = 0 } = latest().frames['a'] ?? {};
  expect(width).toBeCloseTo(200, 6);
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(latest().frames).toEqual(before);
});

it('keeps a mirrored frame mirrored', async () => {
  render(<Editor first={frameAt(0, { flipX: true })} />);
  await dragThenSecondFinger('a');
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(latest().frames['a']).toMatchObject({ x: 0, flipX: true });
});

it.each(['a', 'card', 'corner', 'surface'])(
  'cancels the drag of %s when two fingers move the viewport',
  async testId => {
    render(<Editor pinching={false} />);
    const before = { ...latest().frames };
    const element = await dragThenSecondFinger(testId, 80);
    fireEvent.pointerMove(element, finger(2, 330));
    await nextFrame();
    expect(log.at(-1)).toMatch(/cancel$/);
    expect(latest().frames).toEqual(before);
    expect(latest().viewport.zoom).toBeGreaterThan(1.5);
    const reported = log.length;
    fireEvent.pointerUp(element, finger(2, 330));
    fireEvent.pointerUp(element, finger(1, 130));
    expect(log).toHaveLength(reported);
  }
);

it('keeps the selection when a third finger taps the group being pinched', async () => {
  const onChange = vi.fn<(selected: string[]) => void>();
  function Pinched() {
    const [items, setItems] = useState([
      { id: 'a', frame: frameAt(0) },
      { id: 'b', frame: frameAt(200) },
    ]);
    const group = useGroup({
      items,
      getFrame: item => item.frame,
      onChange: updates =>
        setItems(all => all.map((item, index) => ({ ...item, ...updates[index] }))),
    });
    const sel = useSelection({ items, selected: ['a', 'b'], getFrame: i => i.frame, onChange });
    const pinch = usePinch(group.getPinchOptions());
    return (
      <div {...sel.getSurfaceProps(pinch.getPinchProps())}>
        <Transformer data-testid="group" {...group.getTransformerProps()} />
      </div>
    );
  }
  render(<Pinched />);
  const box = screen.getByTestId('group');
  fireEvent.pointerDown(box, finger(1, 20));
  fireEvent.pointerDown(box, finger(2, 120));
  fireEvent.pointerMove(box, finger(2, 160));
  await nextFrame();
  fireEvent.pointerDown(box, finger(3, 60));
  fireEvent.pointerUp(box, finger(3, 60));
  await act(() => new Promise(resolve => setTimeout(resolve)));
  expect(onChange).not.toHaveBeenCalled();
});

it('ends a move whose handlers are gone, so undo is free again', async () => {
  function Movable() {
    const [frame, setFrame] = useState(frameAt(0));
    const [draggable, setDraggable] = useState(true);
    const { canUndo, undo, onTransaction } = useHistory({ value: frame, onChange: setFrame });
    return (
      <>
        <Transformer
          data-testid="box"
          frame={frame}
          onChange={setFrame}
          onTransaction={onTransaction}
          draggable={draggable}
        />
        <button onClick={() => setDraggable(false)}>Lock</button>
        <button onClick={undo} disabled={!canUndo}>
          Undo
        </button>
      </>
    );
  }
  render(<Movable />);
  const box = screen.getByTestId('box');
  fireEvent.pointerDown(box, finger(1, 0));
  fireEvent.pointerMove(box, finger(1, 40));
  await nextFrame();
  fireEvent.click(screen.getByText('Lock'));
  fireEvent.pointerMove(box, finger(1, 60));
  await nextFrame();
  expect(box.style.left).toBe('60px');
  fireEvent.pointerUp(box, finger(1, 70));
  expect(box.style.left).toBe('70px');
  await nextFrame();
  fireEvent.click(screen.getByText('Undo'));
  expect(box.style.left).toBe('0px');
});

it('sorts items that are rendered into an iframe', async () => {
  const iframe = document.body.appendChild(document.createElement('iframe'));
  const inside = iframe.contentDocument as Document;
  const onChange = vi.fn();
  function Sorted() {
    const items = [{ id: 'x' }, { id: 'y' }];
    const { getItemProps } = useSortable({
      lists: [{ id: 'list', items }],
      getFrame: ({ id }) => frameAt(0, { y: id === 'x' ? 0 : 110 }),
      onChange,
    });
    return createPortal(
      items.map(item => <div key={item.id} data-testid={item.id} {...getItemProps(item)} />),
      inside.body
    );
  }
  const view = iframe.contentWindow as Window & typeof globalThis;
  Object.assign(view.HTMLElement.prototype, {
    setPointerCapture: () => undefined,
    releasePointerCapture: () => undefined,
  });
  const listen = view.addEventListener.bind(view);
  view.addEventListener = (type: string, listener: EventListenerOrEventListenerObject) =>
    listen(type, listener, true);
  render(<Sorted />);
  const item = within(inside.body).getByTestId('x');
  fireEvent.pointerDown(item, finger(1, 50));
  fireEvent.pointerMove(item, finger(1, 50, 160));
  fireEvent.pointerUp(item, finger(1, 50, 160));
  expect(onChange).toHaveBeenCalledWith([{ id: 'list', items: [{ id: 'y' }, { id: 'x' }] }]);
  iframe.remove();
});
