import { describe, expect, it } from 'vitest';
import { HANDLES, aabb, localToSurface, snapToFrames } from '../src';
import { HANDLE_DIRECTION } from '../src/geometry';
import type { Frame, Guide, Handle, Modifiers, SnapContext } from '../src';

const other: Frame = { x: 200, y: 100, width: 100, height: 100, rotation: 0 };
const snap = snapToFrames([other]);

type ContextOptions = { alt?: boolean; ratio?: number | undefined };

function context(handle: Handle, { alt = false, ratio }: ContextOptions = {}): SnapContext {
  const modifiers: Modifiers = { shift: ratio !== undefined, alt, meta: false, ctrl: false };
  return {
    kind: 'resize',
    handle,
    threshold: 4,
    source: 'pointer',
    modifiers,
    ...(ratio === undefined ? {} : { aspectRatio: ratio }),
  };
}

function sidesOf(frame: Frame, axis: Guide['axis']): [number, number] {
  const box = aabb(frame);
  return axis === 'x' ? [box.x, box.x + box.width] : [box.y, box.y + box.height];
}

function distanceToSide(frame: Frame, guide: Guide): number {
  return Math.min(...sidesOf(frame, guide.axis).map(side => Math.abs(side - guide.position)));
}

describe('snapToFrames on resize from the center', () => {
  it('moves both sides when the dragged one lands on a target', () => {
    const candidate: Frame = { x: 20, y: 120, width: 177, height: 40, rotation: 0 };
    expect(snap(candidate, context('e', { alt: true }))).toMatchObject({
      frame: { ...candidate, x: 17, width: 183 },
      guides: [{ axis: 'x', position: 200, from: 100, to: 200 }],
    });
  });

  it('snaps the mirrored side too', () => {
    const candidate: Frame = { x: 303, y: 120, width: 80, height: 40, rotation: 0 };
    expect(snap(candidate, context('e', { alt: true }))!.frame).toEqual({
      ...candidate,
      x: 300,
      width: 86,
    });
  });

  it('snaps both axes of a corner independently', () => {
    const candidate: Frame = { x: 120, y: 53, width: 78, height: 50, rotation: 0 };
    const result = snap(candidate, context('se', { alt: true }))!;
    expect(result.frame).toEqual({ ...candidate, x: 118, y: 56, width: 82, height: 44 });
    expect(result.guides).toMatchObject([
      { axis: 'x', position: 200, from: 56, to: 200 },
      { axis: 'y', position: 100, from: 118, to: 300 },
    ]);
  });
});

describe('snapToFrames on resize with a locked ratio', () => {
  it('snaps the dragged side and derives the other dimension', () => {
    const candidate: Frame = { x: 20, y: 300, width: 177, height: 88.5, rotation: 0 };
    const result = snap(candidate, context('e', { ratio: 2 }))!;
    expect(result.frame).toEqual({ ...candidate, y: 299.25, width: 180, height: 90 });
    expect(result.guides).toMatchObject([{ axis: 'x', position: 200, from: 100, to: 389.25 }]);
  });

  it('ignores the sides that only grow as a side effect', () => {
    const topNearTarget: Frame = { x: 0, y: 102, width: 80, height: 40, rotation: 0 };
    const leftNearTarget: Frame = { x: 202, y: 300, width: 80, height: 40, rotation: 0 };
    expect(snap(topNearTarget, context('e', { ratio: 2 }))).toBeNull();
    expect(snap(leftNearTarget, context('s', { ratio: 2 }))).toBeNull();
    expect(snap(topNearTarget, context('n', { ratio: 2 }))!.frame).toEqual({
      ...topNearTarget,
      x: -2,
      y: 100,
      width: 84,
      height: 42,
    });
  });

  it('follows the dragged side however wide the frame is', () => {
    const candidate: Frame = { x: 400, y: 47, width: 500, height: 50, rotation: 0 };
    expect(snap(candidate, context('s', { ratio: 10 }))!.frame).toEqual({
      ...candidate,
      x: 385,
      width: 530,
      height: 53,
    });
  });

  it('lets the nearest axis drive a corner', () => {
    const candidate: Frame = { x: 117, y: 56, width: 80, height: 43, rotation: 0 };
    const ratio = 80 / 43;
    const result = snap(candidate, context('se', { ratio }))!;
    expect(result.frame.height).toBeCloseTo(44, 9);
    expect(result.frame.width).toBeCloseTo(44 * ratio, 9);
    expect(result.guides).toHaveLength(1);
    expect(result.guides[0]).toMatchObject({ axis: 'y', position: 100 });
  });

  it('adds the guide of the other axis when it lines up as well', () => {
    const candidate: Frame = { x: 120, y: 60, width: 78, height: 39, rotation: 0 };
    const result = snap(candidate, context('se', { ratio: 2 }))!;
    expect(result.frame).toEqual({ ...candidate, width: 80, height: 40 });
    expect(result.guides).toMatchObject([
      { axis: 'x', position: 200, from: 60, to: 200 },
      { axis: 'y', position: 100, from: 120, to: 300 },
    ]);
  });

  it('keeps the ratio while resizing from the center', () => {
    const candidate: Frame = { x: 20, y: 300, width: 177, height: 88.5, rotation: 0 };
    expect(snap(candidate, context('e', { alt: true, ratio: 2 }))!.frame).toEqual({
      ...candidate,
      x: 17,
      y: 298.5,
      width: 183,
      height: 91.5,
    });
  });
});

describe('snapToFrames on resize of a rotated frame', () => {
  it('lands on the target at right angles', () => {
    for (const [rotation, handle] of [
      [90, 'n'],
      [180, 'w'],
      [270, 's'],
      [-90, 's'],
    ] as const) {
      const horizontal = rotation === 180;
      const candidate: Frame = horizontal
        ? { x: 120, y: 300, width: 77, height: 40, rotation }
        : { x: 138.5, y: 281.5, width: 40, height: 77, rotation };
      expect(sidesOf(candidate, 'x')[1]).toBeCloseTo(197, 9);
      const { frame, guides } = snap(candidate, context(handle))!;
      expect(horizontal ? frame.width : frame.height).toBeCloseTo(80, 9);
      expect(horizontal ? frame.height : frame.width).toBe(40);
      expect(sidesOf(frame, 'x')[0]).toBeCloseTo(120, 9);
      expect(sidesOf(frame, 'x')[1]).toBeCloseTo(200, 9);
      expect(guides).toHaveLength(1);
      expect(guides[0]).toMatchObject({ axis: 'x', position: 200, from: 100 });
      expect(guides[0]!.to).toBeCloseTo(sidesOf(frame, 'y')[1], 9);
    }
  });

  it('puts the visual side of a tilted frame on the target', () => {
    const candidate: Frame = { x: 20, y: 120, width: 177, height: 40, rotation: 10 };
    const { frame, guides } = snap(candidate, context('e'))!;
    expect(sidesOf(frame, 'x')[1]).toBeCloseTo(200, 9);
    expect(frame.height).toBe(40);
    expect(guides).toHaveLength(1);
    expect(guides[0]).toMatchObject({ axis: 'x', position: 200 });
  });

  it('snaps both axes of a free corner at once', () => {
    const candidate: Frame = { x: 120, y: 50, width: 60, height: 40, rotation: 20 };
    const [, right] = sidesOf(candidate, 'x');
    const [, bottom] = sidesOf(candidate, 'y');
    const target: Frame = { x: right + 1, y: bottom - 1, width: 500, height: 500, rotation: 0 };
    const { frame, guides } = snapToFrames([target])(candidate, context('se'))!;
    expect(sidesOf(frame, 'x')[1]).toBeCloseTo(right + 1, 9);
    expect(sidesOf(frame, 'y')[1]).toBeCloseTo(bottom - 1, 9);
    expect(guides.map(guide => guide.axis)).toEqual(['x', 'y']);
  });

  it('does not jump when the side is nearly parallel to the drag', () => {
    const candidate: Frame = { x: 0, y: 300, width: 100, height: 40, rotation: 80 };
    const [, right] = sidesOf(candidate, 'x');
    const targetAt = (x: number): Frame => ({ x, y: 0, width: 500, height: 10, rotation: 0 });
    const far = snapToFrames([targetAt(right + 3)]);
    const close = snapToFrames([targetAt(right + 0.5)]);
    const beyondReach = snapToFrames([targetAt(right + 1)]);
    expect(far(candidate, context('e'))).toBeNull();
    expect(beyondReach(candidate, context('e'))).toBeNull();
    const { frame } = close(candidate, context('e'))!;
    expect(sidesOf(frame, 'x')[1]).toBeCloseTo(right + 0.5, 9);
    expect(frame.width - 100).toBeLessThanOrEqual(4);
  });
});

describe('snapToFrames on resize for every handle, rotation and anchor', () => {
  const rotations = [0, 90, 180, 270, 12, 45, 77, -30, -120, 163];
  const offsets = [-3, -1.2, 0.8, 2.5];
  const variants = rotations.flatMap(rotation =>
    [undefined, 1.5].flatMap(ratio => [false, true].map(alt => ({ rotation, ratio, alt })))
  );

  function targetsNear(candidate: Frame): { axis: Guide['axis']; target: Frame }[] {
    return (['x', 'y'] as const).flatMap(axis =>
      sidesOf(candidate, axis).flatMap(side =>
        offsets.map(offset => {
          const position = side + offset;
          const target: Frame =
            axis === 'x'
              ? { x: position, y: 5000, width: 9000, height: 10, rotation: 0 }
              : { x: 5000, y: position, width: 10, height: 9000, rotation: 0 };
          return { axis, target };
        })
      )
    );
  }

  for (const handle of HANDLES) {
    const [hx, hy] = HANDLE_DIRECTION[handle];

    it(`keeps the anchor and the ratio and lands on the target for ${handle}`, () => {
      for (const { rotation, ratio, alt } of variants) {
        const candidate: Frame = { x: 40, y: 70, width: 90, height: 60, rotation };
        const [ax, ay] = alt ? [0, 0] : [-hx, -hy];
        const anchorOf = (frame: Frame) =>
          localToSurface(frame, { x: (ax * frame.width) / 2, y: (ay * frame.height) / 2 });
        const largestChange = alt ? 16 : 8;
        let snapped = 0;
        for (const { axis, target } of targetsNear(candidate)) {
          const snapper = snapToFrames([target], { centers: false });
          const result = snapper(candidate, context(handle, { alt, ratio }));
          if (!result) continue;
          snapped += 1;
          const { frame, guides } = result;
          expect(guides).toHaveLength(1);
          expect(guides[0]).toMatchObject({ axis, position: target[axis] });
          expect(distanceToSide(frame, guides[0]!)).toBeLessThan(1e-9);
          expect(anchorOf(frame).x).toBeCloseTo(anchorOf(candidate).x, 9);
          expect(anchorOf(frame).y).toBeCloseTo(anchorOf(candidate).y, 9);
          expect(Math.abs(frame.width - 90)).toBeLessThanOrEqual(largestChange);
          expect(Math.abs(frame.height - 60)).toBeLessThanOrEqual(largestChange);
          if (ratio) expect(frame.width / frame.height).toBeCloseTo(ratio, 9);
          if (!ratio && hx === 0) expect(frame.width).toBe(90);
          if (!ratio && hy === 0) expect(frame.height).toBe(60);
        }
        expect(snapped).toBeGreaterThanOrEqual(offsets.length);
      }
    });
  }

  it('never returns an empty or broken frame', () => {
    const origins = [
      { x: 198, y: 98 },
      { x: 201, y: 101 },
      { x: 202.5, y: 97 },
    ];
    let snapped = 0;
    for (const handle of HANDLES) {
      for (const { rotation, alt } of variants) {
        for (const ratio of [undefined, 1, 0, NaN, Infinity]) {
          for (const origin of origins) {
            const tiny: Frame = { ...origin, width: 1, height: 1, rotation };
            const result = snap(tiny, context(handle, { alt, ratio }));
            if (!result) continue;
            snapped += 1;
            expect(result.frame.width).toBeGreaterThan(0);
            expect(result.frame.height).toBeGreaterThan(0);
            expect(Object.values(result.frame).every(Number.isFinite)).toBe(true);
          }
        }
      }
    }
    expect(snapped).toBeGreaterThan(0);
  });
});
