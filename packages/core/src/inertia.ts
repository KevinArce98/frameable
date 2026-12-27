import type { Point } from './types';

export type InertiaOptions = {
  timeConstant?: number | undefined;
  minSpeed?: number | undefined;
  maxSpeed?: number | undefined;
};

export type PointSample = Point & { time: number };

export type Glide = { offset: Point; duration: number; timeConstant: number };

const VELOCITY_WINDOW_MS = 100;
const SHORTEST_INTERVAL_MS = 16;
const PAUSE_MS = 50;
const REST_DISTANCE = 0.5;

function sampleAt(time: number, before: PointSample, after: PointSample | undefined): PointSample {
  const gap = after ? after.time - before.time : Infinity;
  if (!after || gap > PAUSE_MS) return { ...before, time };
  const share = (time - before.time) / gap;
  return {
    time,
    x: before.x + (after.x - before.x) * share,
    y: before.y + (after.y - before.y) * share,
  };
}

function samplesSince(samples: readonly PointSample[], now: number): PointSample[] {
  const start = now - VELOCITY_WINDOW_MS;
  return samples.flatMap((sample, index) => {
    if (sample.time >= start) return [sample];
    const next = samples[index + 1];
    return !next || next.time > start ? [sampleAt(start, sample, next)] : [];
  });
}

export function addSample(samples: readonly PointSample[], sample: PointSample): PointSample[] {
  return [...samplesSince(samples, sample.time), sample];
}

export function velocityAt(samples: readonly PointSample[], now: number): Point {
  const recent = samplesSince(samples, now);
  const first = recent[0];
  const last = recent.at(-1);
  if (!first || !last) return { x: 0, y: 0 };
  const seconds = Math.max(now - first.time, SHORTEST_INTERVAL_MS) / 1000;
  return { x: (last.x - first.x) / seconds, y: (last.y - first.y) / seconds };
}

export function glideFrom(
  velocity: Point,
  { timeConstant = 200, minSpeed = 100, maxSpeed = 4000 }: InertiaOptions = {}
): Glide | null {
  const speed = Math.hypot(velocity.x, velocity.y);
  const distance = (Math.min(speed, maxSpeed) * timeConstant) / 1000;
  if (speed < minSpeed || !(distance > REST_DISTANCE)) return null;
  const scale = distance / speed;
  return {
    offset: { x: velocity.x * scale, y: velocity.y * scale },
    duration: timeConstant * Math.log(distance / REST_DISTANCE),
    timeConstant,
  };
}

export function glideOffset({ offset, duration, timeConstant }: Glide, elapsed: number): Point {
  if (elapsed >= duration) return offset;
  const progress = 1 - Math.exp(-Math.max(elapsed, 0) / timeConstant);
  return { x: offset.x * progress, y: offset.y * progress };
}
