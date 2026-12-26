export type Point = { x: number; y: number };

export type Frame = {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  flipX?: boolean;
  flipY?: boolean;
  skewX?: number;
  skewY?: number;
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
  minWidth?: number;
  minHeight?: number;
  maxWidth?: number;
  maxHeight?: number;
  aspectRatio?: number | 'preserve';
  bounds?: Frame;
  obstacles?: readonly Frame[];
  operations?: Operation[];
  rotationStep?: number;
  axis?: Axis;
  flip?: boolean;
};

export type Guide = {
  axis: Axis;
  position: number;
  from?: number;
  to?: number;
  kind?: 'align' | 'gap' | 'size';
};

export type SnapContext = {
  kind: Operation;
  handle?: Handle;
  threshold: number;
  source?: TransactionSource;
  modifiers?: Modifiers;
  initial?: Frame;
  aspectRatio?: number;
};

export type SnapResult = { frame: Frame; guides: Guide[] };

export type Snapper = (candidate: Frame, ctx: SnapContext) => SnapResult | null;
