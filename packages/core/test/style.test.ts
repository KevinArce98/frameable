import { describe, expect, it } from 'vitest';
import { guideToStyle } from '../src';

const bounds = { x: 10, y: 20, width: 300, height: 200, rotation: 0 };

describe('guideToStyle', () => {
  it('draws a vertical line for an alignment on x', () => {
    const style = { position: 'absolute', left: 49.5, top: 5, width: 1, height: 75 };
    expect(guideToStyle({ axis: 'x', position: 50, from: 5, to: 80 })).toEqual(style);
    expect(guideToStyle({ axis: 'x', position: 50, from: 5, to: 80, kind: 'align' })).toEqual(
      style
    );
  });

  it('draws a horizontal line for an alignment on y', () => {
    expect(guideToStyle({ axis: 'y', position: 50, from: 5, to: 80 })).toEqual({
      position: 'absolute',
      left: 5,
      top: 49.5,
      width: 75,
      height: 1,
    });
  });

  it('draws a gap along the axis it is measured on', () => {
    expect(guideToStyle({ axis: 'x', position: 50, from: 5, to: 80, kind: 'gap' })).toEqual({
      position: 'absolute',
      left: 5,
      top: 49.5,
      width: 75,
      height: 1,
    });
    expect(guideToStyle({ axis: 'y', position: 50, from: 5, to: 80, kind: 'gap' })).toEqual({
      position: 'absolute',
      left: 49.5,
      top: 5,
      width: 1,
      height: 75,
    });
  });

  it('centers a thicker line on the position', () => {
    expect(
      guideToStyle({ axis: 'x', position: 50, from: 0, to: 10 }, { thickness: 4 })
    ).toMatchObject({ left: 48, width: 4 });
  });

  it('falls back to the extent of the bounds', () => {
    expect(guideToStyle({ axis: 'x', position: 50 }, { bounds })).toMatchObject({
      top: 20,
      height: 200,
    });
    expect(guideToStyle({ axis: 'y', position: 50 }, { bounds })).toMatchObject({
      left: 10,
      width: 300,
    });
    expect(guideToStyle({ axis: 'x', position: 50, from: 60 }, { bounds })).toMatchObject({
      top: 60,
      height: 160,
    });
    expect(guideToStyle({ axis: 'x', position: 50, to: 60 }, { bounds })).toMatchObject({
      top: 20,
      height: 40,
    });
  });

  it('covers the whole surface without an extent or bounds', () => {
    expect(guideToStyle({ axis: 'x', position: 50 })).toMatchObject({ top: 0, height: '100%' });
    expect(guideToStyle({ axis: 'y', position: 50 })).toMatchObject({ left: 0, width: '100%' });
  });
});
