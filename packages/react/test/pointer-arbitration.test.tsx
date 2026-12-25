import { act, fireEvent, render, screen } from '@testing-library/react';
import { createRef, useImperativeHandle, useRef, useState } from 'react';
import { beforeAll, beforeEach, expect, it } from 'vitest';
import {
  Surface,
  useFrame,
  useGroup,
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
