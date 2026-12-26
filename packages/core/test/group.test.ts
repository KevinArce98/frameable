import { describe, expect, it } from 'vitest';
import {
  applyToGroup,
  center,
  groupBounds,
  groupScaleIsExact,
  groupSizeLimits,
  localToSurface,
  surfaceToLocal,
} from '../src';
import { sharedRotation } from '../src/group';
import type { Frame } from '../src';

const a: Frame = { x: 0, y: 0, width: 100, height: 50, rotation: 0 };
const b: Frame = { x: 200, y: 100, width: 60, height: 80, rotation: 0 };

describe('groupBounds', () => {
  it('returns null for no frames', () => {
    expect(groupBounds([])).toBeNull();
  });

  it('wraps unrotated members', () => {
    expect(groupBounds([a, b])).toEqual({ x: 0, y: 0, width: 260, height: 180, rotation: 0 });
  });

  it('wraps the rotated extent of a member', () => {
    const square: Frame = { x: 0, y: 0, width: 100, height: 100, rotation: 45 };
    const bounds = groupBounds([square])!;
    expect(bounds.width).toBeCloseTo(100 * Math.SQRT2, 9);
    expect(bounds.height).toBeCloseTo(100 * Math.SQRT2, 9);
    expect(center(bounds).x).toBeCloseTo(50, 9);
  });
});

describe('applyToGroup', () => {
  const group = groupBounds([a, b])!;

  it('returns members unchanged for an identity transform', () => {
    const next = applyToGroup([a, b], group, group);
    next.forEach((frame, index) => {
      const original = [a, b][index]!;
      expect(frame.x).toBeCloseTo(original.x, 9);
      expect(frame.y).toBeCloseTo(original.y, 9);
      expect(frame.width).toBeCloseTo(original.width, 9);
      expect(frame.height).toBeCloseTo(original.height, 9);
      expect(frame.rotation).toBeCloseTo(0, 9);
    });
  });

  it('translates every member by the same offset', () => {
    const next = applyToGroup([a, b], group, { ...group, x: group.x + 30, y: group.y - 10 });
    expect(next[0]).toMatchObject({ x: 30, y: -10, width: 100, height: 50 });
    expect(next[1]).toMatchObject({ x: 230, y: 90, width: 60, height: 80 });
  });

  it('scales positions and sizes with the group', () => {
    const next = applyToGroup([a, b], group, {
      ...group,
      width: group.width * 2,
      height: group.height * 2,
    });
    expect(next[0]).toMatchObject({ x: 0, y: 0, width: 200, height: 100 });
    expect(next[1]).toMatchObject({ x: 400, y: 200, width: 120, height: 160 });
  });

  it('rotates every member around the group center', () => {
    const next = applyToGroup([a, b], group, { ...group, rotation: 90 });
    const pivot = center(group);
    next.forEach((frame, index) => {
      const original = [a, b][index]!;
      expect(frame.rotation).toBeCloseTo(90, 9);
      const expected = localToSurface(
        { ...group, rotation: 90 },
        { x: center(original).x - pivot.x, y: center(original).y - pivot.y }
      );
      expect(center(frame).x).toBeCloseTo(expected.x, 9);
      expect(center(frame).y).toBeCloseTo(expected.y, 9);
    });
  });

  it('swaps member dimensions under non-uniform scale when the member is turned 90 degrees', () => {
    const turned: Frame = { x: 0, y: 0, width: 100, height: 40, rotation: 90 };
    const bounds = { x: -20, y: -30, width: 140, height: 100, rotation: 0 };
    const [next] = applyToGroup([turned], bounds, { ...bounds, width: 280 });
    expect(next!.width).toBeCloseTo(100, 9);
    expect(next!.height).toBeCloseTo(80, 9);
  });
});

describe('oriented group bounds', () => {
  it('matches the unrotated bounds at rotation 0', () => {
    expect(groupBounds([a, b], 0)).toEqual(groupBounds([a, b]));
  });

  it('wraps members tightly along the rotated axes', () => {
    const turned: Frame = { x: 0, y: 0, width: 100, height: 40, rotation: 30 };
    const bounds = groupBounds([turned], 30)!;
    expect(bounds.rotation).toBe(30);
    expect(bounds.width).toBeCloseTo(100, 9);
    expect(bounds.height).toBeCloseTo(40, 9);
    expect(center(bounds).x).toBeCloseTo(center(turned).x, 9);
    expect(center(bounds).y).toBeCloseTo(center(turned).y, 9);
  });

  it('keeps the pivot stable across repeated rotations', () => {
    let members = [a, b];
    let rotation = 0;
    const pivot = center(groupBounds(members, rotation)!);
    for (let step = 0; step < 4; step += 1) {
      const from = groupBounds(members, rotation)!;
      const to = { ...from, rotation: rotation + 15 };
      members = applyToGroup(members, from, to);
      rotation += 15;
      const next = center(groupBounds(members, rotation)!);
      expect(next.x).toBeCloseTo(pivot.x, 6);
      expect(next.y).toBeCloseTo(pivot.y, 6);
    }
  });
});

describe('applyToGroup with a rotated group', () => {
  const rotation = 30;
  const group = groupBounds([a, b], rotation)!;

  it('translates members along surface axes', () => {
    const next = applyToGroup([a, b], group, { ...group, x: group.x + 10, y: group.y - 5 });
    expect(center(next[0]!).x).toBeCloseTo(center(a).x + 10, 9);
    expect(center(next[0]!).y).toBeCloseTo(center(a).y - 5, 9);
  });

  it('scales member positions along the group axes', () => {
    const to = { ...group, width: group.width * 2 };
    const next = applyToGroup([a, b], group, to);
    const local = surfaceToLocal(group, center(a));
    const expected = localToSurface(to, { x: local.x * 2, y: local.y });
    expect(center(next[0]!).x).toBeCloseTo(expected.x, 9);
    expect(center(next[0]!).y).toBeCloseTo(expected.y, 9);
  });

  it('returns the original members untouched when nothing changes', () => {
    const next = applyToGroup([a, b], group, { ...group });
    expect(next[0]).toBe(a);
    expect(next[1]).toBe(b);
  });
});

describe('applyToGroup with a member turned off the group axes', () => {
  const turned: Frame = { x: 0, y: 0, width: 100, height: 40, rotation: 45 };
  const bounds = groupBounds([turned])!;

  it('follows the stretched axis and keeps the sheared area', () => {
    const [next] = applyToGroup([turned], bounds, { ...bounds, width: bounds.width * 2 });
    const axis = { x: 2 * 100 * Math.SQRT1_2, y: 100 * Math.SQRT1_2 };
    expect(next!.width).toBeCloseTo(Math.hypot(axis.x, axis.y), 9);
    expect(next!.rotation).toBeCloseTo((Math.atan2(axis.y, axis.x) * 180) / Math.PI, 9);
    expect(next!.width * next!.height).toBeCloseTo(2 * 100 * 40, 9);
  });

  it('stays exact under a uniform scale', () => {
    const [next] = applyToGroup([turned], bounds, {
      ...bounds,
      width: bounds.width * 2,
      height: bounds.height * 2,
    });
    expect(next!.width).toBeCloseTo(200, 9);
    expect(next!.height).toBeCloseTo(80, 9);
    expect(next!.rotation).toBeCloseTo(45, 9);
  });
});

describe('applyToGroup with flat members', () => {
  const vertical: Frame = { x: 50, y: 20, width: 0, height: 100, rotation: 0 };
  const horizontal: Frame = { x: 10, y: 90, width: 100, height: 0, rotation: 0 };
  const dot: Frame = { x: 30, y: 30, width: 0, height: 0, rotation: 25 };
  const group: Frame = { x: 0, y: 0, width: 200, height: 200, rotation: 0 };

  function expectFrame(actual: Frame, expected: Frame) {
    for (const key of ['x', 'y', 'width', 'height', 'rotation'] as const) {
      expect(actual[key], key).toBeCloseTo(expected[key], 9);
    }
  }

  it('moves them without changing size or rotation', () => {
    const members = [
      vertical,
      { ...vertical, rotation: 30 },
      { ...vertical, rotation: -120 },
      { ...horizontal, rotation: 30 },
      dot,
    ];
    const next = applyToGroup(members, group, { ...group, x: 15, y: -5 });
    next.forEach((frame, index) => {
      const member = members[index]!;
      expectFrame(frame, { ...member, x: member.x + 15, y: member.y - 5 });
    });
  });

  it('scales a zero-width member along its own axis', () => {
    const [upright, tilted] = applyToGroup([vertical, { ...vertical, rotation: 30 }], group, {
      ...group,
      width: 600,
      height: 400,
    });
    expect(upright).toMatchObject({ width: 0, height: 200, rotation: 0 });
    const axis = { x: 3 * -50, y: 2 * 100 * Math.cos(Math.PI / 6) };
    expect(tilted!.width).toBe(0);
    expect(tilted!.height).toBeCloseTo(Math.hypot(axis.x, axis.y), 9);
    expect(tilted!.rotation).toBeCloseTo((Math.atan2(-axis.x, axis.y) * 180) / Math.PI, 9);
  });

  it('scales a zero-height member along its own axis', () => {
    const [flat] = applyToGroup([horizontal], group, { ...group, width: 600, height: 400 });
    expect(flat).toMatchObject({ width: 300, height: 0, rotation: 0 });
  });

  it('rotates them with the group', () => {
    const next = applyToGroup([vertical, horizontal, dot], group, { ...group, rotation: 40 });
    expect(next.map(frame => frame.width)).toEqual([0, expect.closeTo(100, 9), 0]);
    expect(next.map(frame => frame.height)).toEqual([expect.closeTo(100, 9), 0, 0]);
    expect(next[0]!.rotation).toBeCloseTo(40, 9);
    expect(next[1]!.rotation).toBeCloseTo(40, 9);
    expect(next[2]!.rotation).toBeCloseTo(65, 9);
  });

  it('keeps the height and rotation of a member whose width axis collapses', () => {
    const square: Frame = { x: 50, y: 50, width: 100, height: 100, rotation: 0 };
    const [narrow] = applyToGroup([square], group, { ...group, width: 0 });
    expectFrame(narrow!, { x: 0, y: 50, width: 0, height: 100, rotation: 0 });
    const [turned] = applyToGroup([{ ...square, rotation: 90 }], group, { ...group, height: 0 });
    expectFrame(turned!, { x: 100, y: -50, width: 0, height: 100, rotation: 90 });
  });
});

describe('groupScaleIsExact', () => {
  const group: Frame = { x: 0, y: 0, width: 100, height: 100, rotation: 30 };

  it('accepts members aligned to the group axes in quarter turns', () => {
    const aligned = [30, 120, -60, 210].map(rotation => ({ ...a, rotation }));
    expect(groupScaleIsExact(aligned, group)).toBe(true);
  });

  it('rejects members at any other angle', () => {
    expect(groupScaleIsExact([{ ...a, rotation: 36 }], group)).toBe(false);
  });
});

describe('sharedRotation', () => {
  it('returns the common rotation of the frames', () => {
    expect(
      sharedRotation([
        { ...a, rotation: 20 },
        { ...b, rotation: 20 },
      ])
    ).toBe(20);
  });

  it('returns 0 when the frames disagree or are empty', () => {
    expect(sharedRotation([{ ...a, rotation: 20 }, b])).toBe(0);
    expect(sharedRotation([])).toBe(0);
  });
});

describe('groupSizeLimits', () => {
  const group: Frame = { x: 0, y: 0, width: 200, height: 100, rotation: 0 };
  const at = (width: number, height: number, rotation = 0): Frame => ({
    x: 0,
    y: 0,
    width,
    height,
    rotation,
  });

  it('stops at the member that reaches its limit first', () => {
    const members = [at(100, 50), at(80, 100)];
    expect(groupSizeLimits(members, group, { minWidth: 40, minHeight: 20 })).toEqual({
      minWidth: 100,
      minHeight: 40,
      maxWidth: Infinity,
      maxHeight: Infinity,
    });
    expect(groupSizeLimits(members, group, { maxWidth: 160, maxHeight: 150 })).toEqual({
      minWidth: 0,
      minHeight: 0,
      maxWidth: 320,
      maxHeight: 150,
    });
  });

  it('measures a member on its side across the group, and a turned one both ways', () => {
    expect(groupSizeLimits([at(100, 50, 90)], group, { minWidth: 25 })).toMatchObject({
      minWidth: 0,
      minHeight: 25,
    });
    const turned = groupSizeLimits([at(100, 50, 30)], group, { minWidth: 25 });
    expect(turned).toMatchObject({ minWidth: 50, minHeight: 25 });
  });

  it('keeps every member inside the limits when the group is as small as it can be', () => {
    const members = [at(100, 50), at(80, 100, 90), at(60, 60, 180)];
    const limits = { minWidth: 30, minHeight: 24 };
    const { minWidth, minHeight } = groupSizeLimits(members, group, limits);
    const smallest = applyToGroup(members, group, { ...group, width: minWidth, height: minHeight });
    for (const { width, height } of smallest) {
      expect(width).toBeGreaterThanOrEqual(30 - 1e-9);
      expect(height).toBeGreaterThanOrEqual(24 - 1e-9);
    }
  });

  it('never asks a group with a member that is too small to grow', () => {
    expect(groupSizeLimits([at(10, 10)], group, { minWidth: 48, maxHeight: 5 })).toMatchObject({
      minWidth: 200,
      maxHeight: 100,
    });
    expect(groupSizeLimits([], { ...group, width: 0 }, { minWidth: 48 })).toMatchObject({
      minWidth: 0,
      maxWidth: Infinity,
    });
  });
});
