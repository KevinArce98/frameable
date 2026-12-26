import { act, render, screen } from '@testing-library/react';
import { Profiler, useRef, useState } from 'react';
import type { ComponentType } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  Surface,
  useDraw,
  useFrame,
  usePinch,
  useSelection,
  useSortable,
  useViewport,
  useWarp,
} from '../src';
import type { Frame, SurfaceHandle, Viewport, Warp } from '../src';

const start: Frame = { x: 0, y: 0, width: 100, height: 50, rotation: 0 };
const reactFlags = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };

beforeEach(() => {
  Object.assign(HTMLElement.prototype, {
    setPointerCapture: vi.fn(),
    releasePointerCapture: vi.fn(),
  });
});

afterEach(() => {
  reactFlags.IS_REACT_ACT_ENVIRONMENT = true;
});

const pointer = (type: string, clientX: number, init: PointerEventInit = {}) =>
  screen.getByTestId('target').dispatchEvent(
    new PointerEvent(`pointer${type}`, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      isPrimary: true,
      buttons: 1,
      clientX,
      clientY: 20,
      ...init,
    })
  );

const paintedAfter = (work: () => void) =>
  new Promise<string | null>(resolve => {
    work();
    requestAnimationFrame(() => resolve(screen.getByTestId('painted').textContent));
  });

const drag = () => {
  pointer('down', 10);
  pointer('move', 50);
};

const pinch = () => {
  const finger = (pointerId: number) => ({
    pointerId,
    pointerType: 'touch',
    isPrimary: pointerId === 1,
  });
  pointer('down', 10, finger(1));
  pointer('down', 50, finger(2));
  pointer('move', 90, finger(2));
};

const Painted = ({ value }: { value: unknown }) => (
  <output data-testid="painted">{JSON.stringify(value)}</output>
);

function DraggedFrame() {
  const [frame, setFrame] = useState(start);
  const box = useFrame({ frame, onChange: setFrame });
  return (
    <div data-testid="target" {...box.getDragProps()}>
      <Painted value={frame.x} />
    </div>
  );
}

function SortedItem() {
  const [items, setItems] = useState([{ id: 'a' }, { id: 'b' }]);
  const { draggedFrame, getItemProps } = useSortable({
    lists: [{ id: 'list', items }],
    getFrame: item => ({ ...start, y: item.id === 'a' ? 0 : 60 }),
    onChange: ([list]) => list && setItems([...list.items]),
  });
  return (
    <div data-testid="target" {...getItemProps(items[0] ?? { id: 'a' })}>
      <Painted value={draggedFrame?.x} />
    </div>
  );
}

function PulledCorner() {
  const [warp, setWarp] = useState<Warp>({});
  const { getCornerProps } = useWarp({ frame: start, warp, onChange: setWarp });
  return (
    <div data-testid="target" {...getCornerProps('nw')}>
      <Painted value={warp.nw?.x} />
    </div>
  );
}

function Marquee() {
  const { marquee, getSurfaceProps } = useSelection({
    items: [],
    selected: [],
    getFrame: () => start,
    getId: String,
    onChange: () => undefined,
  });
  return (
    <div data-testid="target" {...getSurfaceProps()}>
      <Painted value={marquee?.width} />
    </div>
  );
}

function DrawnFrame() {
  const { frame, getDrawProps } = useDraw({ onDraw: () => undefined });
  return (
    <div data-testid="target" {...getDrawProps()}>
      <Painted value={frame?.width} />
    </div>
  );
}

function PinchedFrame() {
  const [frame, setFrame] = useState(start);
  const { getPinchProps } = usePinch({ frame, onChange: setFrame });
  return (
    <div data-testid="target" {...getPinchProps()}>
      <Painted value={frame.width} />
    </div>
  );
}

it.each<[string, ComponentType, () => void, string]>([
  ['useFrame', DraggedFrame, drag, '40'],
  ['useSortable', SortedItem, drag, '40'],
  ['useWarp', PulledCorner, drag, '0.4'],
  ['useSelection', Marquee, drag, '40'],
  ['useDraw', DrawnFrame, () => (drag(), pointer('move', 50, { clientY: 60 })), '40'],
  ['usePinch', PinchedFrame, pinch, '200'],
])('%s shows a move in the animation frame that computes it', async (_, Example, work, painted) => {
  render(<Example />);
  reactFlags.IS_REACT_ACT_ENVIRONMENT = false;
  expect(await paintedAfter(work)).toBe(painted);
});

it('useViewport shows every step of an animation in its own frame', async () => {
  const reported: number[] = [];
  function Canvas() {
    const surface = useRef<SurfaceHandle>(null);
    const [viewport, setViewport] = useState<Viewport>({ zoom: 1, pan: { x: 0, y: 0 } });
    const { zoomTo } = useViewport({
      viewport,
      surface,
      onChange: next => {
        reported.push(next.zoom);
        setViewport(next);
      },
    });
    return (
      <Surface ref={surface}>
        <button onClick={() => zoomTo(4, undefined, { duration: 60 })}>Zoom</button>
        <Painted value={viewport.zoom} />
      </Surface>
    );
  }
  render(<Canvas />);
  reactFlags.IS_REACT_ACT_ENVIRONMENT = false;
  screen.getByRole('button').click();
  const late: (string | null)[] = [];
  while (reported.at(-1) !== 4) {
    const painted = await paintedAfter(() => undefined);
    if (painted !== JSON.stringify(reported.at(-1) ?? 1)) late.push(painted);
  }
  expect(late).toEqual([]);
});

it('commits a drag frame once, with everything it reports', async () => {
  const onRender = vi.fn();
  function Box() {
    const [frame, setFrame] = useState(start);
    const [phase, setPhase] = useState('');
    const box = useFrame({
      frame,
      onChange: setFrame,
      onTransaction: transaction => setPhase(transaction.phase),
    });
    return (
      <div data-testid="target" {...box.getDragProps()}>
        <Painted value={[frame.x, phase, box.isActive]} />
      </div>
    );
  }
  render(
    <Profiler id="box" onRender={onRender}>
      <Box />
    </Profiler>
  );
  act(drag);
  reactFlags.IS_REACT_ACT_ENVIRONMENT = false;
  await paintedAfter(() => undefined);
  onRender.mockClear();
  expect(await paintedAfter(() => pointer('move', 70))).toBe('[60,"update",true]');
  expect(onRender).toHaveBeenCalledTimes(1);
});
