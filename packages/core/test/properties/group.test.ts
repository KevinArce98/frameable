import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  aabb,
  alignFrames,
  applyToGroup,
  corners,
  distributeFrames,
  groupBounds,
  groupScaleIsExact,
  toChildSpace,
  toParentSpace,
} from '../../src';
import type { Alignment, Axis, Frame } from '../../src';
import { rotatePoint } from '../../src/geometry';
import { angles, anyFrames, points, turnedFrames } from './arbitraries';
import { expectSameCorners, expectSamePoint, forAll } from './helpers';

const members = fc.array(anyFrames, { minLength: 1, maxLength: 5 });
const rows = fc.array(anyFrames, { minLength: 3, maxLength: 6 });
const axes = fc.constantFrom<Axis>('x', 'y');
const alignments = fc.constantFrom<Alignment>('left', 'center', 'right', 'top', 'middle', 'bottom');

const lengthOf = (frame: Frame, axis: Axis) => (axis === 'x' ? frame.width : frame.height);

describe('any group', () => {
  it('comes back from any transformation', () =>
    forAll(
      members,
      angles,
      turnedFrames,
      fc.record({ flipX: fc.boolean(), flipY: fc.boolean() }),
      (frames, rotation, target, flips) => {
        const from = groupBounds(frames, rotation)!;
        fc.pre(groupScaleIsExact(frames, from));
        const to = { ...target, ...flips };
        const back = applyToGroup(applyToGroup(frames, from, to), to, from);
        back.forEach((frame, index) => expectSameCorners(frame, frames[index]!));
      }
    ));

  it('fills the box that it is given', () =>
    forAll(members, angles, turnedFrames, (frames, rotation, to) => {
      const from = groupBounds(frames, rotation)!;
      fc.pre(groupScaleIsExact(frames, from));
      expectSameCorners(groupBounds(applyToGroup(frames, from, to), to.rotation)!, to);
    }));

  it('turns its members around a point when it has no size', () =>
    forAll(anyFrames, points, angles, (frame, point, rotation) => {
      const pivot = { ...point, width: 0, height: 0, rotation: 0 };
      const [turned] = applyToGroup([frame], pivot, { ...pivot, rotation });
      const before = corners(frame);
      corners(turned!).forEach((corner, index) =>
        expectSamePoint(corner, rotatePoint(before[index]!, point, rotation))
      );
    }));

  it('aligns once and for all', () =>
    forAll(members, alignments, (frames, alignment) => {
      const aligned = alignFrames(frames, alignment);
      alignFrames(aligned, alignment).forEach((frame, index) =>
        expectSameCorners(frame, aligned[index]!)
      );
    }));

  it('distributes its members with equal gaps between both ends', () =>
    forAll(rows, axes, (frames, axis) => {
      const before = groupBounds(frames)!;
      const occupied = frames.reduce((sum, frame) => sum + lengthOf(aabb(frame), axis), 0);
      const gap = (lengthOf(before, axis) - occupied) / (frames.length - 1);
      fc.pre(gap >= 0);
      const boxes = distributeFrames(frames, axis)
        .map(aabb)
        .sort((a, b) => a[axis] - b[axis]);
      expect(groupBounds(boxes)![axis]).toBeCloseTo(before[axis], 5);
      boxes.slice(1).forEach((box, index) => {
        const previous = boxes[index]!;
        expect(box[axis] - previous[axis] - lengthOf(previous, axis)).toBeCloseTo(gap, 5);
      });
    }));
});

it('a frame goes into any parent and back out', () =>
  forAll(anyFrames, anyFrames, (child, parent) =>
    expectSameCorners(toChildSpace(toParentSpace(child, parent), parent), child)
  ));
