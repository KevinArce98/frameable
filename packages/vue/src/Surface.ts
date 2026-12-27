import type { Viewport } from 'frameable-core';
import { announceSurface, createSurface } from 'frameable-interactions';
import type { AutoPan, SurfaceHandle } from 'frameable-interactions';
import { defineComponent, h, onBeforeUnmount, onMounted, provide, shallowRef } from 'vue';
import type { PropType } from 'vue';
import type { PublicComponent } from './component';
import { afterViewportChange } from './lifecycle';
import { SURFACE, useSurface } from './useSurface';

export type SurfaceProps = {
  viewport?: Viewport | undefined;
  autoScroll?: AutoPan | undefined;
};

const component = defineComponent({
  name: 'FrameableSurface',
  props: {
    viewport: Object as PropType<Viewport>,
    autoScroll: { type: [Boolean, Object] as PropType<AutoPan>, default: true },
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
    let withdraw = () => {};
    onMounted(() => {
      withdraw = announceSurface(surface);
    });
    onBeforeUnmount(() => withdraw());
    provide(SURFACE, surface);
    expose(surface);
    return () => h('div', { ref: element, style: { position: 'relative' } }, slots.default?.());
  },
});

export const Surface: PublicComponent<SurfaceProps, SurfaceHandle> = component as typeof component &
  PublicComponent<SurfaceProps, SurfaceHandle>;
