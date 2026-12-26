import { act, fireEvent, render, screen } from '@testing-library/react';
import { useReducer, useState } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Transformer, snapToFrames, useFrame } from '../src';
import type { AnyTransaction, Frame, Guide } from '../src';

beforeAll(() => {
  HTMLElement.prototype.setPointerCapture = () => undefined;
  HTMLElement.prototype.releasePointerCapture = () => undefined;
});

const frameAt = (x: number): Frame => ({ x, y: 0, width: 100, height: 100, rotation: 0 });
const snap = snapToFrames([frameAt(300)]);
const pointer = (clientX: number) => ({ pointerId: 1, isPrimary: true, buttons: 1, clientX });
const nextFrame = () =>
  act(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));

async function dragBy(testId: string, distance: number) {
  const box = screen.getByTestId(testId);
  fireEvent.pointerDown(box, pointer(0));
  fireEvent.pointerMove(box, pointer(distance));
  await nextFrame();
  return box;
}

function Box({ id, onGuides }: { id: string; onGuides: (guides: Guide[]) => void }) {
  const [frame, setFrame] = useState(frameAt(0));
  return (
    <Transformer
      data-testid={id}
      frame={frame}
      onChange={setFrame}
      snap={snap}
      onGuidesChange={next => onGuides(next)}
    />
  );
}

describe('onGuidesChange', () => {
  it('can be a new function on every render that always renders again', () => {
    const calls = vi.fn();
    function App() {
      const [, dispatch] = useReducer((_: object, next: object) => next, {});
      return (
        <Box
          id="a"
          onGuides={guides => {
            calls(guides);
            dispatch({ guides });
          }}
        />
      );
    }
    render(<App />);
    expect(calls).not.toHaveBeenCalled();
  });

  it('keeps the guides of one frame while another has none', async () => {
    function App() {
      const [guides, setGuides] = useState<Guide[]>([]);
      return (
        <>
          <Box id="a" onGuides={next => setGuides(next)} />
          <Box id="b" onGuides={next => setGuides(next)} />
          <output>{guides.length}</output>
        </>
      );
    }
    render(<App />);
    const box = await dragBy('a', 298);
    expect(screen.getByRole('status').textContent).not.toBe('0');
    fireEvent.pointerUp(box, pointer(298));
    expect(screen.getByRole('status').textContent).toBe('0');
  });

  it('reports no guides once more when the frame goes away', async () => {
    const calls = vi.fn();
    const { unmount } = render(<Box id="a" onGuides={calls} />);
    await dragBy('a', 298);
    calls.mockClear();
    unmount();
    expect(calls.mock.calls).toEqual([[[]]]);
  });
});

it('stays empty when its frame is removed during a drag', async () => {
  const onTransaction = vi.fn<(transaction: AnyTransaction) => void>();
  function App() {
    const [frame, setFrame] = useState<Frame | null>(frameAt(0));
    return (
      <>
        <Transformer
          data-testid="box"
          frame={frame}
          onChange={setFrame}
          onTransaction={onTransaction}
        />
        <button onClick={() => setFrame(null)}>Remove</button>
      </>
    );
  }
  render(<App />);
  await dragBy('box', 40);
  fireEvent.click(screen.getByText('Remove'));
  expect(screen.queryByTestId('box')).toBeNull();
  expect(onTransaction.mock.calls.map(([{ phase }]) => phase)).toEqual([
    'start',
    'update',
    'cancel',
  ]);
});

it('merges any attribute of the element and keeps its handlers over an empty one', () => {
  const handle = vi.fn();
  function Boxes() {
    const [frame, setFrame] = useState(frameAt(0));
    const box = useFrame({ frame, onChange: setFrame });
    const empty = { onPointerDown: null } as unknown as { onPointerDown: () => void };
    return (
      <>
        <div {...box.getDragProps({ 'data-testid': 'box', ...empty })}>{frame.x}</div>
        <button type="button" {...box.getHandleProps('e', { ref: handle })} />
      </>
    );
  }
  render(<Boxes />);
  const box = screen.getByTestId('box');
  fireEvent.pointerDown(box, pointer(0));
  fireEvent.pointerUp(box, pointer(40));
  expect(box.textContent).toBe('40');
  expect(handle).toHaveBeenCalledWith(screen.getByRole('button'));
});
