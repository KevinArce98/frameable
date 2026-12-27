import { screenSurface } from 'frameable-interactions';
import type { SurfaceHandle } from 'frameable-interactions';
import { hasInjectionContext, inject, toValue } from 'vue';
import type { InjectionKey, MaybeRefOrGetter } from 'vue';

export type SurfaceOption = MaybeRefOrGetter<SurfaceHandle | null | undefined>;

export const SURFACE: InjectionKey<SurfaceHandle> = Symbol.for('frameable.surface@1');

export function useSurface(): SurfaceHandle {
  return hasInjectionContext() ? inject(SURFACE, screenSurface) : screenSurface;
}

export function useSurfaceGetter(option: SurfaceOption | undefined): () => SurfaceHandle {
  const injected = useSurface();
  return () => toValue(option) ?? injected;
}
