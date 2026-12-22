import type { Viewport } from 'frameable-core';
import { getCurrentInstance, onDeactivated, onScopeDispose, watch } from 'vue';

export function cancelWhenInterrupted(isDisabled: () => boolean, cancel: () => void): void {
  watch(isDisabled, disabled => {
    if (disabled) cancel();
  });
  if (getCurrentInstance()) onDeactivated(cancel);
  onScopeDispose(cancel);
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
