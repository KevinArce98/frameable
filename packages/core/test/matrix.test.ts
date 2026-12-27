import { describe, expect, it } from 'vitest';
import {
  fromViewport,
  multiply,
  runSnappers,
  screenDeltaToSurface,
  screenToSurface,
  snapToGrid,
  surfaceToScreen,
  toStyle,
} from '../src';
import type { Matrix } from '../src';
import { rotateVector } from '../src/geometry';
import {
  applyToVector,
  identity,
  invert,
  rotationMatrix,
  scaling,
  translation,
} from '../src/matrix';

describe('viewport matrices', () => {
  it('maps surface to screen with pan and zoom', () => {
    const m = fromViewport({ zoom: 2, pan: { x: 10, y: 20 } });
    expect(surfaceToScreen({ x: 5, y: 5 }, m)).toEqual({ x: 20, y: 30 });
    expect(screenToSurface({ x: 20, y: 30 }, m)).toEqual({ x: 5, y: 5 });
  });

  it('scales pointer deltas without translation', () => {
    const m = fromViewport({ zoom: 2, pan: { x: 500, y: 500 } });
    expect(screenDeltaToSurface({ x: 10, y: -4 }, m)).toEqual({ x: 5, y: -2 });
  });

  it('composes an outer css scale with an inner viewport', () => {
    const outer = { a: 0.5, b: 0, c: 0, d: 0.5, e: 100, f: 100 };
    const m = multiply(outer, fromViewport({ zoom: 2, pan: { x: 10, y: 0 } }));
    expect(surfaceToScreen({ x: 0, y: 0 }, m)).toEqual({ x: 105, y: 100 });
    expect(surfaceToScreen({ x: 10, y: 10 }, m)).toEqual({ x: 115, y: 110 });
  });

  const expectMatrix = (actual: Matrix, expected: Matrix) => {
    for (const entry of ['a', 'b', 'c', 'd', 'e', 'f'] as const)
      expect(actual[entry], entry).toBeCloseTo(expected[entry]);
  };
  const quarterTurn: Matrix = { a: 0, b: 1, c: -1, d: 0, e: 0, f: 0 };

  it('builds translations, scales and turns of the plane', () => {
    expect(translation(3, -4)).toEqual({ a: 1, b: 0, c: 0, d: 1, e: 3, f: -4 });
    expect(scaling(2, 3)).toEqual({ a: 2, b: 0, c: 0, d: 3, e: 0, f: 0 });
    expectMatrix(rotationMatrix(90), quarterTurn);
    const { x, y } = surfaceToScreen({ x: 10, y: 0 }, rotationMatrix(30));
    expect(x).toBeCloseTo(8.66);
    expect(y).toBeCloseTo(5);
  });

  it('applies the second matrix first', () => {
    const [turn, move] = [rotationMatrix(90), translation(10, 0)];
    expectMatrix(multiply(turn, move), { ...quarterTurn, e: 0, f: 10 });
    expectMatrix(multiply(move, turn), { ...quarterTurn, e: 10, f: 0 });
    expectMatrix(multiply(scaling(2, 3), turn), { a: 0, b: 3, c: -2, d: 0, e: 0, f: 0 });
  });

  it('inverts a matrix that turns, scales and moves', () => {
    const matrix = { a: 0, b: 2, c: -4, d: 0, e: 10, f: 20 };
    expectMatrix(invert(matrix), { a: 0, b: -0.25, c: 0.5, d: 0, e: -10, f: 2.5 });
    expectMatrix(multiply(invert(matrix), matrix), identity);
    const point = screenToSurface({ x: 2, y: 26 }, matrix);
    expect(point.x).toBeCloseTo(3);
    expect(point.y).toBeCloseTo(2);
    expect(() => invert({ a: 0, b: 0, c: 0, d: 0, e: 0, f: 0 })).toThrow();
  });

  it('turns and scales a distance without moving it', () => {
    const matrix = { a: 0, b: 2, c: -4, d: 0, e: 10, f: 20 };
    expect(applyToVector(matrix, { x: 3, y: 2 })).toEqual({ x: -8, y: 6 });
    const delta = screenDeltaToSurface({ x: -8, y: 6 }, matrix);
    expect(delta.x).toBeCloseTo(3);
    expect(delta.y).toBeCloseTo(2);
    const turned = rotateVector({ x: 10, y: 0 }, 90);
    expect(turned.x).toBeCloseTo(0);
    expect(turned.y).toBeCloseTo(10);
  });
});

describe('snapping', () => {
  const frame = { x: 13, y: 22, width: 101, height: 47, rotation: 0 };

  it('snaps the position on move and the dragged edges on resize', () => {
    const moved = runSnappers(frame, snapToGrid(8), { kind: 'move', threshold: 4 });
    expect(moved.frame).toEqual({ ...frame, x: 16, y: 24 });
    const resized = runSnappers(frame, [snapToGrid(8)], {
      kind: 'resize',
      handle: 'se',
      threshold: 4,
    });
    expect(resized.frame).toEqual({ ...frame, width: 99, height: 50 });
  });

  it('does nothing for rotation and without snappers', () => {
    expect(runSnappers(frame, snapToGrid(8), { kind: 'rotate', threshold: 4 }).frame).toEqual(
      frame
    );
    expect(runSnappers(frame, undefined, { kind: 'move', threshold: 4 }).frame).toBe(frame);
  });
});

describe('styles', () => {
  it('produces absolute positioning with rotation', () => {
    expect(toStyle({ x: 1, y: 2, width: 3, height: 4, rotation: 0 }).transform).toBe('none');
    expect(toStyle({ x: 1, y: 2, width: 3, height: 4, rotation: 15 }).transform).toBe(
      'rotate(15deg)'
    );
  });
});
