import { describe, expect, it } from 'vitest';
import { snapToLines, snapToRotation } from '../src';
import type { Frame, SnapContext } from '../src';

const base: Frame = { x: 100, y: 100, width: 100, height: 50, rotation: 0 };
const moving: SnapContext = { kind: 'move', threshold: 4, source: 'pointer' };

describe('snapToLines', () => {
  const snap = snapToLines([
    { axis: 'x', position: 203 },
    { axis: 'y', position: 98 },
  ]);

  it('aligns edges and centers, with guides that have no extent', () => {
    expect(snap(base, moving)).toEqual({
      frame: { ...base, x: 103, y: 98 },
      guides: [
        { axis: 'x', position: 203 },
        { axis: 'y', position: 98 },
      ],
    });
    expect(snap({ ...base, x: 151, y: 300 }, moving)?.frame.x).toBe(153);
  });

  it('snaps the dragged edge while resizing', () => {
    expect(snap(base, { ...moving, kind: 'resize', handle: 'e' })?.frame).toEqual({
      ...base,
      width: 103,
    });
  });

  it('does nothing out of reach, from the keyboard or without lines', () => {
    expect(snap({ ...base, x: 300, y: 300 }, moving)).toBeNull();
    expect(snap(base, { ...moving, source: 'keyboard' })).toBeNull();
    expect(snapToLines([])(base, moving)).toBeNull();
  });
});

describe('snapToRotation', () => {
  const rotating: SnapContext = { ...moving, kind: 'rotate' };
  const turned = (rotation: number): Frame => ({ ...base, rotation });
  const snap = snapToRotation([turned(12), 45]);

  it('has nothing to snap to without references', () => {
    expect(snapToRotation([], { threshold: Infinity })(turned(10), rotating)).toBeNull();
  });

  it.each([
    [10, 12],
    [14.9, 12],
    [43, 45],
    [100.5, 102],
    [-80, -78],
    [-170, -168],
    [179, null],
    [20, null],
  ])('turns %d degrees into %s', (rotation, expected) => {
    const result = snap(turned(rotation), rotating);
    if (expected === null) expect(result).toBeNull();
    else expect(result?.frame.rotation).toBeCloseTo(expected);
  });

  it('takes a threshold in degrees', () => {
    expect(snapToRotation([0], { threshold: 10 })(turned(8), rotating)?.frame.rotation).toBe(0);
  });

  it('leaves moves, keys and the steps of Shift alone', () => {
    const modifiers = { shift: true, alt: false, meta: false, ctrl: false };
    expect(snap(turned(10), moving)).toBeNull();
    expect(snap(turned(10), { ...rotating, source: 'keyboard' })).toBeNull();
    expect(snap(turned(10), { ...rotating, modifiers })).toBeNull();
    expect(snapToRotation([])(turned(10), rotating)).toBeNull();
  });
});
