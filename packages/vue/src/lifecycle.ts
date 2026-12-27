import type { Viewport } from 'frameable-core';
import { getCurrentInstance, onDeactivated, onScopeDispose, watch } from 'vue';

export function whenInterrupted(isDisabled: () => boolean, stop: () => void): void {
  watch(isDisabled, disabled => {
    if (disabled) stop();
  });
  if (getCurrentInstance()) onDeactivated(stop);
  onScopeDispose(stop);
}

export function afterViewportChange(
  viewport: () => Viewport | undefined,
  listener: () => void
): void {
  const viewportKey = () => {
    const { zoom, pan } = viewport() ?? {};
    return [zoom, pan?.x, pan?.y].join();
  };
  watch(viewportKey, () => listener(), { flush: 'post' });
}
