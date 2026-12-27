import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import * as first from '../src';
import { pointer, start } from './helpers';

it('works with a Surface from another copy of the package', async () => {
  vi.resetModules();
  vi.doMock('react', () => vi.importActual('react'));
  const second: typeof first = await import('../src');
  expect(second.Surface).not.toBe(first.Surface);
  function Layer() {
    const [frame, setFrame] = useState(start);
    const { getDragProps } = second.useFrame({ frame, onChange: setFrame });
    return (
      <div data-testid="layer" {...getDragProps()}>
        {frame.x}
      </div>
    );
  }
  render(
    <first.Surface viewport={{ zoom: 2 }}>
      <Layer />
    </first.Surface>
  );
  const layer = screen.getByTestId('layer');
  fireEvent.pointerDown(layer, pointer(0, 0));
  fireEvent.pointerUp(layer, pointer(40, 0));
  expect(layer.textContent).toBe(String(start.x + 20));
});
