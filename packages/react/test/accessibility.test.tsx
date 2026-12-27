import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { expect, it } from 'vitest';
import {
  Transformer,
  describeTransaction,
  describeWarp,
  useAnnouncer,
  useFrame,
  useSelection,
  useSortable,
  useWarp,
} from '../src';
import type { Frame, WarpTransaction } from '../src';

const frame: Frame = { x: 0, y: 0, width: 100, height: 100, rotation: 0 };
const items = [{ id: 'a', frame }];

function Editor({ disabled = false, selectedDescription = 'selected' }) {
  const [selected, setSelected] = useState(['a']);
  const box = useFrame({
    frame,
    onChange: () => undefined,
    disabled,
    constraints: { operations: ['move'] },
  });
  const sel = useSelection({
    items,
    selected,
    onChange: setSelected,
    getFrame: item => item.frame,
    selectedDescription,
  });
  const sort = useSortable({
    lists: [{ id: 'list', items }],
    getFrame: item => item.frame,
    onChange: () => undefined,
    disabled,
  });
  const warp = useWarp({ frame, onChange: () => undefined, disabled });
  const drag = box.getDragProps();
  return (
    <div data-testid="surface" {...sel.getSurfaceProps()}>
      <div
        data-testid="box"
        {...drag}
        {...box.getKeyboardProps()}
        {...sel.getItemProps(items[0]!)}
      />
      <div data-testid="card" {...sort.getItemProps(items[0]!)} />
      <div data-testid="corner" {...warp.getCornerProps('nw')} />
      {selected.length > 0 && (
        <Transformer data-testid="outline" frame={frame} onChange={() => undefined} />
      )}
    </div>
  );
}

const attribute = (id: string, name: string) => screen.getByTestId(id).getAttribute(name);

it('describes the selected item and its keys', () => {
  render(<Editor selectedDescription="seleccionado" />);
  expect(attribute('box', 'aria-description')).toBe('seleccionado');
  expect(attribute('box', 'aria-keyshortcuts')).toBe('Enter');
  expect(attribute('card', 'aria-keyshortcuts')).toBe('Enter');
  expect(attribute('corner', 'aria-keyshortcuts')).toContain('ArrowUp');
});

it('tells when an element is disabled and lets touches scroll', () => {
  const { rerender } = render(<Editor />);
  for (const id of ['box', 'card', 'corner']) {
    expect(attribute(id, 'aria-disabled')).toBeNull();
    expect(screen.getByTestId(id).style.touchAction).toBe('none');
  }
  rerender(<Editor disabled />);
  for (const id of ['box', 'card', 'corner']) {
    expect(attribute(id, 'aria-disabled')).toBe('true');
    expect(screen.getByTestId(id).style.touchAction).toBe('');
  }
});

it('moves the focus to the surface when Escape removes the focused outline', async () => {
  render(<Editor />);
  act(() => screen.getByTestId('outline').focus());
  fireEvent.keyDown(screen.getByTestId('outline'), { key: 'Escape' });
  expect(screen.queryByTestId('outline')).toBeNull();
  await act(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
  expect(document.activeElement).toBe(screen.getByTestId('surface'));
});

it('keeps the bracket keys from the browser when the frame cannot rotate', () => {
  render(<Editor />);
  expect(fireEvent.keyDown(screen.getByTestId('box'), { key: '[', metaKey: true })).toBe(false);
});

it('describes warps and survives them in the announcer', () => {
  const transaction: WarpTransaction = {
    id: 'w1',
    kind: 'warp',
    phase: 'end',
    corner: 'nw',
    initial: {},
    warp: { nw: { x: 0.2, y: -0.05 } },
    modifiers: { shift: false, alt: false, meta: false, ctrl: false },
    source: 'keyboard',
  };
  expect(describeWarp(transaction)).toBe('Top left corner moved, x 20%, y -5%');
  expect(describeWarp({ ...transaction, warp: {} })).toBeNull();
  expect(describeWarp({ ...transaction, phase: 'cancel' })).toBe(
    'Top left corner is back where it was'
  );
  expect(describeTransaction(transaction)).toBe(describeWarp(transaction));
  function Announcer() {
    const { onTransaction, getLiveRegionProps } = useAnnouncer();
    return (
      <>
        <button onClick={() => onTransaction(transaction)} />
        <div {...getLiveRegionProps()} />
      </>
    );
  }
  render(<Announcer />);
  fireEvent.click(screen.getByRole('button'));
  expect(screen.getByRole('status').textContent).toBe('Top left corner moved, x 20%, y -5%');
});
