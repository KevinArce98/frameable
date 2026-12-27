import { glideFrom, glideOffset, screenDeltaToSurface, velocityAt } from 'frameable-core';
import type { Glide, InertiaOptions, Matrix, Point, PointSample } from 'frameable-core';
import { onNextFrame } from './batch';
import type { Batch } from './batch';
import { prefersReducedMotion } from './motion';
import { shared } from './shared';

export type Inertia = boolean | InertiaOptions;

type GlideListeners = {
  view: Window;
  batch?: Batch | undefined;
  onStep: (offset: Point, isLast: boolean) => void;
  onPress: () => void;
};

export function planGlide(
  samples: readonly PointSample[],
  matrix: Matrix,
  inertia: Inertia | undefined
): Glide | null {
  if (!inertia || prefersReducedMotion()) return null;
  const velocity = velocityAt(samples, performance.now());
  const glide = glideFrom(velocity, inertia === true ? {} : inertia);
  return glide && { ...glide, offset: screenDeltaToSurface(glide.offset, matrix) };
}

const endings = shared('glides', () => new Set<() => void>());

export function endGlides(): void {
  for (const end of [...endings]) end();
}

export function startGlide(
  glide: Glide,
  { view, batch, onStep, onPress }: GlideListeners
): () => void {
  const startedAt = performance.now();
  let raf = 0;
  const step = () => {
    raf = onNextFrame(view, step, batch);
    const elapsed = performance.now() - startedAt;
    onStep(glideOffset(glide, elapsed), elapsed >= glide.duration);
  };
  raf = onNextFrame(view, step, batch);
  endings.add(onPress);
  view.addEventListener('pointerdown', onPress, true);
  return () => {
    endings.delete(onPress);
    view.cancelAnimationFrame(raf);
    view.removeEventListener('pointerdown', onPress, true);
  };
}
