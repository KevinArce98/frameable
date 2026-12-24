import { glideFrom, glideOffset, screenDeltaToSurface, velocityAt } from 'frameable-core';
import type { Glide, InertiaOptions, Matrix, Point, PointSample } from 'frameable-core';

export type Inertia = boolean | InertiaOptions;

type GlideListeners = {
  onStep: (offset: Point, isLast: boolean) => void;
  onPress: () => void;
};

function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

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

export function startGlide(glide: Glide, { onStep, onPress }: GlideListeners): () => void {
  const startedAt = performance.now();
  let raf = 0;
  const step = () => {
    raf = requestAnimationFrame(step);
    const elapsed = performance.now() - startedAt;
    onStep(glideOffset(glide, elapsed), elapsed >= glide.duration);
  };
  raf = requestAnimationFrame(step);
  window.addEventListener('pointerdown', onPress, true);
  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener('pointerdown', onPress, true);
  };
}
