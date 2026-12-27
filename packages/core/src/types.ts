export type Point = { x: number; y: number };

export type Frame = {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  flipX?: boolean | undefined;
  flipY?: boolean | undefined;
  skewX?: number | undefined;
  skewY?: number | undefined;
};

export type Handle = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';

export type Matrix = { a: number; b: number; c: number; d: number; e: number; f: number };

export type Viewport = { zoom?: number; pan?: Point };

export type Operation = 'move' | 'resize' | 'rotate' | 'skew';

export type TransactionKind = Operation | 'pinch';

export type TransactionPhase = 'start' | 'update' | 'end' | 'cancel';

export type Axis = 'x' | 'y';

export type TransactionSource = 'pointer' | 'keyboard' | 'programmatic';

export type Modifiers = { shift: boolean; alt: boolean; meta: boolean; ctrl: boolean };

export type Constraints = {
  minWidth?: number | undefined;
  minHeight?: number | undefined;
  maxWidth?: number | undefined;
  maxHeight?: number | undefined;
  aspectRatio?: number | 'preserve' | undefined;
  bounds?: Frame | undefined;
  obstacles?: readonly Frame[] | undefined;
  operations?: readonly Operation[] | undefined;
  rotationStep?: number | undefined;
  axis?: Axis | undefined;
  flip?: boolean | undefined;
};

export type Guide = {
  axis: Axis;
  position: number;
  from?: number | undefined;
  to?: number | undefined;
  kind?: 'align' | 'gap' | 'size' | undefined;
  frames?: readonly Frame[] | undefined;
};

export type SnapContext = {
  kind: Operation;
  handle?: Handle | undefined;
  threshold: number;
  source?: TransactionSource | undefined;
  modifiers?: Modifiers | undefined;
  initial?: Frame | undefined;
  unsnapped?: Frame | undefined;
  aspectRatio?: number | undefined;
};

export type SnapResult = { frame: Frame; guides: Guide[] };

export type Snapper = (candidate: Frame, ctx: SnapContext) => SnapResult | null;
