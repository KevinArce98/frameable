import type { Viewport } from 'frameable-core';
import { createSurface } from 'frameable-interactions';
import type { SurfaceHandle } from 'frameable-interactions';
import { defineComponent, h, provide, shallowRef } from 'vue';
import type { PropType } from 'vue';
import type { PublicComponent } from './component';
import { afterViewportChange } from './lifecycle';
import { SURFACE, useSurface } from './useSurface';

export type SurfaceProps = {
  viewport?: Viewport | undefined;
  autoScroll?: boolean | undefined;
};

const component = defineComponent({
  name: 'FrameableSurface',
  props: {
    viewport: Object as PropType<Viewport>,
    autoScroll: { type: Boolean, default: true },
  },
  setup(props, { expose, slots }) {
    const element = shallowRef<HTMLElement | null>(null);
    const viewport = () => props.viewport;
    const parent = useSurface();
    const surface = createSurface({
      element: () => element.value,
      viewport,
      autoScroll: () => props.autoScroll,
      parent: () => parent,
    });
    afterViewportChange(viewport, surface.invalidate);
    provide(SURFACE, surface);
    expose(surface);
    return () => h('div', { ref: element, style: { position: 'relative' } }, slots.default?.());
  },
});

export const Surface: PublicComponent<SurfaceProps, SurfaceHandle> = component as typeof component &
  PublicComponent<SurfaceProps, SurfaceHandle>;
