import { describe, expect, it } from 'vitest';
import { addSample, glideFrom, glideOffset, velocityAt } from '../src';
import type { PointSample } from '../src';

const sample = (time: number, x: number, y = 0): PointSample => ({ time, x, y });

describe('velocityAt', () => {
  it('measures pixels per second over the last samples', () => {
    const samples = [sample(0, 0), sample(20, 10, 4), sample(40, 20, 8)];
    expect(velocityAt(samples, 40)).toEqual({ x: 500, y: 200 });
  });

  it('forgets what happened before a pause', () => {
    const samples = [sample(0, 0), sample(20, 100), sample(200, 100)];
    expect(velocityAt(samples, 200)).toEqual({ x: 0, y: 0 });
  });

  it('counts the time the pointer rested before the release', () => {
    expect(velocityAt([sample(0, 0), sample(20, 20)], 80).x).toBe(250);
  });

  it('stays finite for samples taken at the same instant', () => {
    expect(velocityAt([sample(5, 0), sample(5, 8)], 5).x).toBe(500);
    expect(velocityAt([], 5)).toEqual({ x: 0, y: 0 });
  });

  it('keeps the recent samples and where the pointer was before them', () => {
    const samples = addSample([sample(-80, 1), sample(0, 4), sample(90, 9)], sample(150, 15));
    expect(samples).toEqual([sample(50, 4), sample(90, 9), sample(150, 15)]);
  });

  it.each([60, 90, 120])('is exact for a steady throw at %i Hz', hertz => {
    const interval = 1000 / hertz;
    let samples: PointSample[] = [];
    for (let time = 0; time <= 400; time += interval)
      samples = addSample(samples, sample(time, time * 1.5));
    const last = samples.at(-1)?.time ?? 0;
    expect(velocityAt(samples, last).x).toBeCloseTo(1500);
  });

  it('does not take a slip after a rest for a throw', () => {
    const rested = [sample(0, 0), sample(20, 200), sample(600, 201), sample(612, 203)];
    const slip = rested.reduce<PointSample[]>(addSample, []);
    expect(glideFrom(velocityAt(slip, 612))).toBeNull();
  });
});

describe('glideFrom', () => {
  it('travels the speed times the time constant', () => {
    const glide = glideFrom({ x: 600, y: -800 }, { timeConstant: 300 });
    expect(glide?.offset.x).toBeCloseTo(180);
    expect(glide?.offset.y).toBeCloseTo(-240);
  });

  it('caps the speed and keeps the direction', () => {
    const glide = glideFrom({ x: 6000, y: 8000 }, { timeConstant: 100, maxSpeed: 1000 });
    expect(glide?.offset.x).toBeCloseTo(60);
    expect(glide?.offset.y).toBeCloseTo(80);
  });

  it('does not start from a slow release or without a time constant', () => {
    expect(glideFrom({ x: 99, y: 0 })).toBeNull();
    expect(glideFrom({ x: 0, y: 0 }, { minSpeed: 0 })).toBeNull();
    expect(glideFrom({ x: 1000, y: 0 }, { timeConstant: 0 })).toBeNull();
  });
});

describe('glideOffset', () => {
  const glide = glideFrom({ x: 1000, y: 500 });
  if (!glide) throw new Error('The release is fast enough to glide');

  it('decays from the release to the resting point', () => {
    const steps = [0, 50, 100, 200, 400].map(elapsed => glideOffset(glide, elapsed).x);
    const travels = steps.slice(1).map((x, index) => x - (steps[index] ?? 0));
    expect(steps[0]).toBe(0);
    expect(travels[1]).toBeLessThan(travels[0] ?? 0);
    expect(steps.at(-1)).toBeLessThan(200);
  });

  it('leaves at the speed of the pointer', () => {
    expect(glideOffset(glide, 0.01).x / 0.01).toBeCloseTo(1, 3);
  });

  it('rests exactly on the offset, less than half a pixel after the last step', () => {
    expect(glideOffset(glide, glide.duration)).toEqual(glide.offset);
    const { x, y } = glideOffset(glide, glide.duration - 1e-6);
    expect(Math.hypot(glide.offset.x - x, glide.offset.y - y)).toBeCloseTo(0.5, 3);
  });
});
