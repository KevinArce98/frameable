import { describe, expect, it } from 'vitest';
import { HANDLES, handleCursor } from '../src';

describe('handleCursor', () => {
  it('maps every handle of an unrotated frame', () => {
    expect(HANDLES.map(handle => handleCursor(handle))).toEqual([
      'ns-resize',
      'nesw-resize',
      'ew-resize',
      'nwse-resize',
      'ns-resize',
      'nesw-resize',
      'ew-resize',
      'nwse-resize',
    ]);
  });

  it('turns with the frame', () => {
    expect(handleCursor('n', 45)).toBe('nesw-resize');
    expect(handleCursor('n', 90)).toBe('ew-resize');
    expect(handleCursor('e', 90)).toBe('ns-resize');
    expect(handleCursor('se', 180)).toBe('nwse-resize');
  });

  it('rounds to the nearest 45 degrees', () => {
    expect(handleCursor('n', 22)).toBe('ns-resize');
    expect(handleCursor('n', 23)).toBe('nesw-resize');
    expect(handleCursor('n', -22)).toBe('ns-resize');
    expect(handleCursor('n', -23)).toBe('nwse-resize');
  });

  it('accepts negative and large rotations', () => {
    for (const handle of HANDLES) {
      for (let rotation = -180; rotation <= 180; rotation += 10) {
        const cursor = handleCursor(handle, rotation);
        expect(handleCursor(handle, rotation - 720)).toBe(cursor);
        expect(handleCursor(handle, rotation + 3600)).toBe(cursor);
        expect(handleCursor(handle, rotation + 180)).toBe(cursor);
      }
    }
  });
});
