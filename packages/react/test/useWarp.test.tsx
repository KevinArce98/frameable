import { act, fireEvent, render, screen } from '@testing-library/react';
import { useRef, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { CORNERS, Surface, toWarpedStyle, useWarp } from '../src';
import type {
  Frame,
  SurfaceHandle,
  UseWarpOptions,
  UseWarpResult,
  Warp,
  WarpTransaction,
} from '../src';
import { phasesOf, pointer } from './helpers';

const frame: Frame = { x: 10, y: 20, width: 100, height: 50, rotation: 0 };

function Harness({
  expose,
  ...options
}: Partial<UseWarpOptions> & { expose: (result: UseWarpResult, warp: Warp | undefined) => void }) {
  const [warp, setWarp] = useState<Warp>();
  const surface = useRef<SurfaceHandle>(null);
  const result = useWarp({ frame, warp, onChange: setWarp, surface, ...options });
  expose(result, warp);
  return (
    <Surface ref={surface} viewport={{ zoom: 2 }}>
      <div data-testid="box" style={toWarpedStyle(frame, warp)} />
      {CORNERS.map(corner => (
        <span key={corner} data-testid={corner} {...result.getCornerProps(corner)} />
      ))}
    </Surface>
  );
}

function setup(options: Partial<UseWarpOptions> = {}) {
  const current = {} as { result: UseWarpResult; warp: Warp | undefined };
  const onTransaction = vi.fn<(transaction: WarpTransaction) => void>();
  const expose = (result: UseWarpResult, warp: Warp | undefined) =>
    Object.assign(current, { result, warp });
  const view = render(<Harness onTransaction={onTransaction} {...options} expose={expose} />);
  return { ...view, current, onTransaction };
}

describe('useWarp', () => {
  it('moves a corner, its place on the surface and the style', () => {
    const { current } = setup();
    const corner = screen.getByTestId('se');
    expect(current.result.corners[2]).toEqual({ x: 110, y: 70 });
    fireEvent.pointerDown(corner, pointer(0, 0));
    fireEvent.pointerMove(corner, pointer(9, 0));
    expect(current.result.isActive).toBe(true);
    fireEvent.pointerUp(corner, pointer(40, 20));
    expect(current.warp).toEqual({ se: { x: 0.2, y: 0.2 } });
    expect(current.result.corners[2]).toEqual({ x: 130, y: 80 });
    expect(current.result.isActive).toBe(false);
    expect(screen.getByTestId('box').style.transform).toContain('matrix3d(');
  });

  it('gives each corner a name, a focus stop and arrow keys', () => {
    const { current, onTransaction } = setup();
    const corner = screen.getByRole('group', { name: 'Bottom left corner' });
    expect(corner.tabIndex).toBe(0);
    fireEvent.keyDown(corner, { key: 'ArrowLeft' });
    expect(current.warp?.sw?.x).toBeCloseTo(-0.01);
    expect(onTransaction.mock.calls.map(([{ phase }]) => phase)).toEqual([
      'start',
      'update',
      'end',
    ]);
  });

  it('cancels a drag on unmount', () => {
    const { onTransaction, unmount } = setup();
    fireEvent.pointerDown(screen.getByTestId('nw'), pointer(0, 0));
    fireEvent.pointerMove(screen.getByTestId('nw'), pointer(9, 0));
    unmount();
    expect(onTransaction.mock.lastCall?.[0].phase).toBe('cancel');
  });
});

it('moves a corner by the steps that the app sets', () => {
  const { current } = setup({ keyboardSteps: { distance: 10 } });
  fireEvent.keyDown(screen.getByTestId('nw'), { key: 'ArrowRight' });
  expect(current.warp?.nw?.x).toBeCloseTo(0.1);
});

it('changes the shape from code with a stable function', () => {
  const { current, onTransaction } = setup();
  const { transform, reset } = current.result;
  act(() => transform({ se: { x: 0.5, y: 0 } }));
  expect(current.warp).toEqual({ se: { x: 0.5, y: 0 } });
  expect(current.result.corners[2]).toEqual({ x: 160, y: 70 });
  expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'end']);
  act(() => reset());
  expect(current.warp).toEqual({});
  expect(current.result).toMatchObject({ transform, reset });
});
