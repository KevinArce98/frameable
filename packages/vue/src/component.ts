import type {
  AllowedComponentProps,
  ComponentCustomProps,
  HTMLAttributes,
  Slot,
  VNodeProps,
} from 'vue';

type RootAttributes = Omit<HTMLAttributes, keyof AllowedComponentProps>;

export type PublicComponent<Props, Exposed = unknown> = new () => Exposed & {
  $props: VNodeProps & AllowedComponentProps & ComponentCustomProps & RootAttributes & Props;
  $slots: { default?: Slot };
};
