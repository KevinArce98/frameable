import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  aabb,
  clampViewport,
  fitViewport,
  fromViewport,
  interpolateViewport,
  revealViewport,
  screenToSurface,
  surfaceToScreen,
  visibleFrame,
  zoomAround,
} from '../../src';
import { fitsInside } from '../../src/geometry';
import { satisfiesConstraints } from '../../src/constraints';
import { anyFrames, points, sizes, viewports } from './arbitraries';
import { expectSamePoint, forAll } from './helpers';

describe('any viewport', () => {
  it('takes a point to the screen and back', () =>
    forAll(viewports, points, (viewport, point) => {
      const matrix = fromViewport(viewport);
      expectSamePoint(screenToSurface(surfaceToScreen(point, matrix), matrix), point);
    }));

  it('zooms around what is under the pointer', () =>
    forAll(viewports, viewports, points, (viewport, { zoom }, pointer) => {
      const zoomed = zoomAround(viewport, zoom, pointer);
      expectSamePoint(
        screenToSurface(pointer, fromViewport(zoomed)),
        screenToSurface(pointer, fromViewport(viewport))
      );
    }));

  it('is put inside its bounds once and for all', () =>
    forAll(viewports, sizes, anyFrames, (viewport, screen, bounds) => {
      const clamped = clampViewport(viewport, screen, bounds);
      expectSamePoint(clampViewport(clamped, screen, bounds).pan, clamped.pan);
    }));

  it('shows the whole frame that it fits', () =>
    forAll(sizes, anyFrames, (screen, frame) => {
      const fitted = fitViewport(frame, screen, { minZoom: 0, maxZoom: Infinity })!;
      const visible = visibleFrame(fitted, screen);
      expect(satisfiesConstraints(aabb(frame), { bounds: visible })).toBe(true);
    }));

  it('moves only once to reveal a frame, and shows all of it when there is room', () =>
    forAll(viewports, sizes, anyFrames, (viewport, screen, frame) => {
      const revealed = revealViewport(viewport, screen, frame);
      expectSamePoint(revealViewport(revealed, screen, frame).pan, revealed.pan);
      const visible = visibleFrame(revealed, screen);
      if (fitsInside(frame, visible))
        expect(satisfiesConstraints(frame, { bounds: visible })).toBe(true);
    }));

  it('goes to another one without leaving the way between both', () =>
    forAll(viewports, viewports, fc.integer({ min: 0, max: 100 }), (from, to, percent) => {
      const { zoom } = interpolateViewport(from, to, percent / 100);
      expect(zoom).toBeGreaterThanOrEqual(Math.min(from.zoom, to.zoom) - 1e-9);
      expect(zoom).toBeLessThanOrEqual(Math.max(from.zoom, to.zoom) + 1e-9);
      expectSamePoint(interpolateViewport(from, to, 0).pan, from.pan);
      expect(interpolateViewport(from, to, 1)).toEqual(to);
    }));
});
