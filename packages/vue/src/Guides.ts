import type { Frame, Guide } from 'frameable-core';
import { labelGuides } from 'frameable-interactions';
import type { FormatLength } from 'frameable-interactions';
import { defineComponent, h, mergeProps } from 'vue';
import type { PropType } from 'vue';
import type { PublicComponent } from './component';
import { guideToStyle } from './style';

export type GuidesProps = {
  guides: readonly Guide[];
  zoom?: number | undefined;
  bounds?: Frame | undefined;
  formatLength?: FormatLength | undefined;
};

const component = defineComponent({
  name: 'FrameableGuides',
  inheritAttrs: false,
  props: {
    guides: { type: Array as PropType<readonly Guide[]>, required: true },
    zoom: { type: Number, default: 1 },
    bounds: Object as PropType<Frame>,
    formatLength: Function as PropType<FormatLength>,
  },
  setup(props, { attrs }) {
    return () => {
      const { guides, zoom, bounds, formatLength } = props;
      const options = { thickness: 1 / zoom, ...(bounds ? { bounds } : {}) };
      return labelGuides(guides, formatLength).map(({ key, guide, modifier, measure }) =>
        h(
          'div',
          mergeProps(
            {
              key,
              'aria-hidden': 'true',
              class: ['frameable-guide', modifier],
              ...measure,
              style: { ...guideToStyle(guide, options), pointerEvents: 'none' },
            },
            attrs
          )
        )
      );
    };
  },
});

export const Guides: PublicComponent<GuidesProps> = component;
