import type { FitOptions, Frame, RevealOptions, Viewport } from 'frameable-core';
import { createViewportController, panStateFor } from 'frameable-interactions';
import type {
  AnimationOptions,
  AutoPan,
  Inertia,
  PanOnDrag,
  PanState,
  ViewportOptions,
  WheelMode,
  ZoomToOptions,
} from 'frameable-interactions';
import {
  computed,
  getCurrentInstance,
  onActivated,
  onDeactivated,
  onScopeDispose,
  shallowRef,
  toValue,
  watch,
} from 'vue';
import type { ComputedRef, MaybeRefOrGetter } from 'vue';
import type { Complete } from './complete';
import { whenInterrupted } from './lifecycle';
import { useSurfaceGetter } from './useSurface';
import type { SurfaceOption } from './useSurface';

export type UseViewportOptions = {
  viewport: MaybeRefOrGetter<Viewport>;
  onChange: (viewport: Required<Viewport>) => void;
  minZoom?: MaybeRefOrGetter<number | undefined>;
  maxZoom?: MaybeRefOrGetter<number | undefined>;
  autoPan?: MaybeRefOrGetter<AutoPan | undefined>;
  bounds?: MaybeRefOrGetter<Frame | undefined>;
  touch?: MaybeRefOrGetter<boolean | undefined>;
  wheel?: MaybeRefOrGetter<WheelMode | undefined>;
  panOnDrag?: MaybeRefOrGetter<PanOnDrag | undefined>;
  shortcuts?: MaybeRefOrGetter<boolean | undefined>;
  inertia?: MaybeRefOrGetter<Inertia | undefined>;
  disabled?: MaybeRefOrGetter<boolean | undefined>;
  surface?: SurfaceOption;
};

export type UseViewportResult = {
  panState: ComputedRef<PanState>;
  zoomTo: (zoom: number, options?: ZoomToOptions) => void;
  fit: (target: Frame | readonly Frame[], options?: FitOptions & AnimationOptions) => void;
  reveal: (target: Frame | readonly Frame[], options?: RevealOptions & AnimationOptions) => void;
  cancel: () => void;
};

export function useViewport(options: UseViewportOptions): UseViewportResult {
  const viewport = computed(() => {
    const { zoom = 1, pan = { x: 0, y: 0 } } = toValue(options.viewport);
    return { zoom, pan: { ...pan } };
  });
  const reported = shallowRef<PanState>('idle');
  const panState = computed(() =>
    panStateFor(reported.value, {
      panOnDrag: toValue(options.panOnDrag),
      disabled: toValue(options.disabled),
    })
  );
  const surface = useSurfaceGetter(options.surface);
  const { connect, disconnect, zoomTo, fit, reveal, cancel } = createViewportController({
    options: (): Complete<ViewportOptions> => ({
      viewport: viewport.value,
      onChange: options.onChange,
      minZoom: toValue(options.minZoom),
      maxZoom: toValue(options.maxZoom),
      autoPan: toValue(options.autoPan),
      bounds: toValue(options.bounds),
      touch: toValue(options.touch),
      wheel: toValue(options.wheel),
      panOnDrag: toValue(options.panOnDrag),
      shortcuts: toValue(options.shortcuts),
      inertia: toValue(options.inertia),
      disabled: toValue(options.disabled),
    }),
    surface,
    setState: next => {
      reported.value = next;
    },
  });
  watch(
    () => surface().element(),
    () => connect(),
    { flush: 'post', immediate: true }
  );
  whenInterrupted(() => Boolean(toValue(options.disabled)), cancel);
  onScopeDispose(disconnect);
  if (getCurrentInstance()) {
    onActivated(connect);
    onDeactivated(disconnect);
  }

  return { panState, zoomTo, fit, reveal, cancel };
}
