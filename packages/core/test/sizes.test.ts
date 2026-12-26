import { describe, expect, it } from 'vitest';
import { guideToStyle, handlePosition, runSnappers, snapToFrames, snapToSizes } from '../src';
import type { Frame, SnapContext } from '../src';

const card: Frame = { x: 300, y: 0, width: 120, height: 80, rotation: 0 };
const base: Frame = { x: 0, y: 200, width: 117, height: 50, rotation: 0 };
const resizing: SnapContext = { kind: 'resize', handle: 'se', threshold: 4 };
const snap = snapToSizes([card, { ...card, x: 600, width: 200, height: 53 }]);

describe('snapToSizes', () => {
  it('takes the closest width and height, each from its own frame', () => {
    expect(snap(base, resizing)?.frame).toEqual({ ...base, width: 120, height: 53 });
  });

  it('keeps the side opposite to the handle in place', () => {
    const snapped = snap(base, { ...resizing, handle: 'nw' })?.frame ?? base;
    expect(handlePosition(snapped, 'se')).toEqual(handlePosition(base, 'se'));
    expect(snap(base, { ...resizing, handle: 'e' })?.frame).toEqual({ ...base, width: 120 });
  });

  it('measures both frames, along the side that matches', () => {
    const { guides = [] } = snap(base, { ...resizing, handle: 'e' }) ?? {};
    expect(guides).toEqual([
      { axis: 'x', position: 225, from: 0, to: 120, kind: 'size', frames: [card] },
      { axis: 'x', position: 40, from: 300, to: 420, kind: 'size', frames: [card] },
    ]);
    expect(guides.map(guide => guideToStyle(guide))).toMatchObject([
      { left: 0, top: 224.5, width: 120, height: 1 },
      { left: 300, top: 39.5, width: 120, height: 1 },
    ]);
  });

  it('measures a frame turned a quarter along the other axis and skips tilted ones', () => {
    const sideways = { ...base, x: 0, y: 0, rotation: 90 };
    const upright = snap(sideways, { ...resizing, handle: 'e' })?.guides ?? [];
    expect(upright.map(({ axis }) => axis)).toEqual(['y', 'x']);
    const tilted = snap({ ...base, rotation: 30 }, { ...resizing, handle: 'e' });
    expect(tilted?.frame.width).toBe(120);
    expect(tilted?.guides).toHaveLength(1);
  });

  it('keeps a locked ratio with the closer side', () => {
    const wide = { ...base, width: 78, height: 52 };
    const snapped = snap(wide, { ...resizing, aspectRatio: 1.5 })?.frame;
    expect(snapped).toMatchObject({ width: 79.5, height: 53 });
  });

  it('grows around the center with Alt and without a handle', () => {
    const modifiers = { shift: false, alt: true, meta: false, ctrl: false };
    const thin = { ...base, width: 113, height: 10 };
    expect(snap(thin, { ...resizing, modifiers })?.frame).toMatchObject({ x: -3.5, width: 120 });
    expect(snap(thin, { kind: 'resize', threshold: 4 })?.frame).toMatchObject({ x: -3.5 });
    expect(snap(thin, resizing)).toBeNull();
  });

  it('leaves moves, keys and far sizes alone', () => {
    expect(snap(base, { ...resizing, kind: 'move' })).toBeNull();
    expect(snap(base, { ...resizing, source: 'keyboard' })).toBeNull();
    expect(snap({ ...base, width: 150, height: 300 }, resizing)).toBeNull();
  });

  it('loses its guides when a later snapper changes the size', () => {
    const edge = { ...card, x: 121, y: 500, width: 40, height: 40 };
    const { frame, guides } = runSnappers(base, [snap, snapToFrames([edge], { centers: false })], {
      ...resizing,
      handle: 'e',
    });
    expect(frame.width).toBe(121);
    expect(guides.map(({ kind }) => kind)).not.toContain('size');
  });
});
