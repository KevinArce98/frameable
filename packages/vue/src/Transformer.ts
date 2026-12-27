import { HANDLES, SKEW_HANDLES, handleCursor } from 'frameable-core';
import type { Constraints, Frame, Guide, Handle, Snapper, Transaction } from 'frameable-core';
import { EMPTY_FRAME, roomForHandles } from 'frameable-interactions';
import type { Inertia, KeyboardSteps, SurfaceHandle } from 'frameable-interactions';
import { computed, defineComponent, h, mergeProps, onBeforeUnmount, toRefs } from 'vue';
import type { PropType } from 'vue';
import type { PublicComponent } from './component';
import { toStyle } from './style';
import { useInterruptibleFrame } from './useFrame';
import type { FrameController, UseFrameOptions } from './useFrame';

type DuplicateListener = (transaction: Transaction) => void;

export type TransformerProps = {
  frame?: Frame | null | undefined;
  controller?: FrameController | undefined;
  handles?: readonly Handle[] | undefined;
  rotate?: boolean | undefined;
  skew?: boolean | undefined;
  draggable?: boolean | undefined;
  zoom?: number | undefined;
  constraints?: Constraints | undefined;
  snap?: Snapper | readonly Snapper[] | undefined;
  snapThreshold?: number | undefined;
  dragThreshold?: number | undefined;
  pressDelay?: number | undefined;
  disabled?: boolean | undefined;
  interactiveSelector?: string | false | undefined;
  modifiers?: boolean | undefined;
  keyboardSteps?: KeyboardSteps | undefined;
  inertia?: Inertia | undefined;
  label?: string | undefined;
  surface?: SurfaceHandle | null | undefined;
  'onUpdate:frame'?: ((frame: Frame) => void) | undefined;
  onTransaction?: ((transaction: Transaction) => void) | undefined;
  onDuplicate?: DuplicateListener | DuplicateListener[] | undefined;
  onGuidesChange?: ((guides: Guide[]) => void) | undefined;
};

const component = defineComponent({
  name: 'FrameableTransformer',
  props: {
    frame: { type: Object as PropType<Frame | null>, default: null },
    controller: Object as PropType<FrameController>,
    handles: { type: Array as PropType<readonly Handle[]>, default: () => HANDLES },
    rotate: { type: Boolean, default: true },
    skew: Boolean,
    draggable: { type: Boolean, default: true },
    zoom: { type: Number, default: 1 },
    constraints: Object as PropType<Constraints>,
    snap: [Function, Array] as PropType<Snapper | readonly Snapper[]>,
    snapThreshold: Number,
    dragThreshold: Number,
    pressDelay: Number,
    disabled: Boolean,
    interactiveSelector: {
      type: [String, Boolean] as PropType<string | false>,
      default: undefined,
    },
    modifiers: { type: Boolean, default: true },
    keyboardSteps: Object as PropType<KeyboardSteps>,
    onDuplicate: [Function, Array] as PropType<DuplicateListener | DuplicateListener[]>,
    inertia: { type: [Boolean, Object] as PropType<Inertia>, default: undefined },
    label: String,
    surface: Object as PropType<SurfaceHandle | null>,
  },
  emits: ['update:frame', 'transaction', 'guidesChange'],
  setup(props, { emit, slots }) {
    const { result: own, interrupt } = useInterruptibleFrame({
      ...toRefs(props),
      frame: () => props.frame ?? EMPTY_FRAME,
      disabled: () => props.disabled || props.frame === null,
      get onDuplicate() {
        const listeners = [props.onDuplicate ?? []].flat();
        if (listeners.length === 0) return undefined;
        return (transaction: Transaction) => listeners.forEach(listener => listener(transaction));
      },
      onChange: frame => {
        if (props.frame !== null) emit('update:frame', frame);
      },
      onTransaction: transaction => emit('transaction', transaction),
      onGuidesChange: (guides: Guide[]) => emit('guidesChange', guides),
    } as UseFrameOptions);
    const ownController: FrameController = {
      ...own,
      frame: computed(() => (props.frame ? own.frame.value : null)),
    };
    onBeforeUnmount(interrupt);

    return () => {
      const { controller = ownController, handles, rotate, skew, draggable, zoom } = props;
      const frame = controller.frame.value;
      if (!frame) return null;
      const movable = draggable && controller.operations.value.includes('move');
      const drag = controller.getDragProps();
      const operations = 'data-frameable-disabled' in drag ? [] : controller.operations.value;
      const body = mergeProps(
        controller.getKeyboardProps(),
        movable ? drag : { style: { pointerEvents: 'none' } },
        {
          class: 'frameable-transformer',
          'data-frameable-active': controller.isActive.value ? '' : undefined,
          style: {
            ...toStyle(frame),
            '--frameable-zoom': zoom,
            '--frameable-room': roomForHandles(frame, zoom),
          },
        }
      );
      const grip = { 'aria-hidden': 'true', style: { pointerEvents: 'auto' } };
      return h('div', body, [
        skew &&
          operations.includes('skew') &&
          SKEW_HANDLES.map(handle =>
            h(
              'span',
              mergeProps(controller.getSkewProps(handle), grip, {
                key: `skew-${handle}`,
                class: ['frameable-skew', `frameable-skew--${handle}`],
              })
            )
          ),
        operations.includes('resize') &&
          handles.map(handle =>
            h(
              'span',
              mergeProps(controller.getHandleProps(handle), grip, {
                key: handle,
                class: ['frameable-handle', `frameable-handle--${handle}`],
                style: { '--frameable-cursor': handleCursor(handle, frame.rotation) },
              })
            )
          ),
        rotate &&
          operations.includes('rotate') &&
          h('span', mergeProps(controller.getRotateProps(), grip, { class: 'frameable-rotate' })),
        slots.default?.(),
      ]);
    };
  },
});

export const Transformer: PublicComponent<TransformerProps> = component;
