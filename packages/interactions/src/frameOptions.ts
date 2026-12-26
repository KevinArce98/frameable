import type { Constraints, Frame, Guide, Snapper, Transaction } from 'frameable-core';
import type { Inertia } from './inertia';

export type KeyboardSteps = {
  distance?: number | undefined;
  largeDistance?: number | undefined;
  angle?: number | undefined;
  largeAngle?: number | undefined;
};

export type FrameOptions = {
  frame: Frame;
  onChange: (frame: Frame) => void;
  onTransaction?: ((transaction: Transaction) => void) | undefined;
  constraints?: Constraints | undefined;
  snap?: Snapper | readonly Snapper[] | undefined;
  snapThreshold?: number | undefined;
  dragThreshold?: number | undefined;
  pressDelay?: number | undefined;
  disabled?: boolean | undefined;
  interactiveSelector?: string | false | undefined;
  modifiers?: boolean | undefined;
  keyboardSteps?: KeyboardSteps | undefined;
  onDuplicate?: ((transaction: Transaction) => void) | undefined;
  onGuidesChange?: ((guides: Guide[]) => void) | undefined;
  inertia?: Inertia | undefined;
};
