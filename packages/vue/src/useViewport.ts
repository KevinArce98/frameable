import type { FitOptions, Frame, Point, Viewport } from 'frameable-core';
import { createViewportController } from 'frameable-interactions';
import type { AutoPan, PanState } from 'frameable-interactions';
import { computed, onScopeDispose, shallowRef, toValue, watch } from 'vue';
import type { ComputedRef, MaybeRefOrGetter } from 'vue';
import { cancelWhenInterrupted } from './lifecycle';
import { useSurfaceGetter } from './useSurface';
import type { SurfaceOption } from './useSurface';

export type UseViewportOptions = {
  viewport: MaybeRefOrGetter<Viewport>;
  onChange: (viewport: Required<Viewport>) => void;
  minZoom?: MaybeRefOrGetter<number | undefined>;
  maxZoom?: MaybeRefOrGetter<number | undefined>;
  autoPan?: MaybeRefOrGetter<AutoPan | undefined>;
  disabled?: MaybeRefOrGetter<boolean | undefined>;
  surface?: SurfaceOption;
};

export type UseViewportResult = {
  panState: ComputedRef<PanState>;
  zoomTo: (zoom: number, point?: Point) => void;
  fit: (target: Frame | readonly Frame[], options?: FitOptions) => void;
  cancel: () => void;
};

export function useViewport(options: UseViewportOptions): UseViewportResult {
  const viewport = computed(() => ({ ...toValue(options.viewport) }));
  const panState = shallowRef<PanState>('idle');
  const surface = useSurfaceGetter(options.surface);
  const { connect, disconnect, zoomTo, fit, cancel } = createViewportController({
    options: () => ({
      viewport: viewport.value,
      onChange: options.onChange,
      minZoom: toValue(options.minZoom),
      maxZoom: toValue(options.maxZoom),
      autoPan: toValue(options.autoPan),
      disabled: toValue(options.disabled),
    }),
    surface,
    setState: next => {
      panState.value = next;
    },
  });
  watch(
    () => surface().element(),
    () => connect(),
    { flush: 'post', immediate: true }
  );
  cancelWhenInterrupted(() => Boolean(toValue(options.disabled)), cancel);
  onScopeDispose(disconnect);

  return { panState: computed(() => panState.value), zoomTo, fit, cancel };
}
