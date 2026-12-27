import type { SortPosition, SortableList } from './sort';
import type {
  Frame,
  Handle,
  Modifiers,
  TransactionKind,
  TransactionPhase,
  TransactionSource,
} from './types';
import type { SkewHandle } from './skew';
import type { Corner, Warp } from './warp';

export type TransactionBase<Kind extends string = string> = {
  id: string;
  kind: Kind;
  phase: TransactionPhase;
  modifiers: Modifiers;
  source: TransactionSource;
};

type FrameTransaction<Kind extends TransactionKind, UsedHandle> = TransactionBase<Kind> & {
  handle?: UsedHandle | undefined;
  initial: Frame;
  frame: Frame;
  delta: Partial<Frame>;
  duplicate?: true;
};

export type Transaction =
  | FrameTransaction<'move', undefined>
  | FrameTransaction<'resize', Handle>
  | FrameTransaction<'rotate', undefined>
  | FrameTransaction<'skew', SkewHandle>
  | FrameTransaction<'pinch', undefined>;

export type GroupMemberChange = { id: string; initial: Frame; frame: Frame };

export type GroupTransaction = Transaction & { members: GroupMemberChange[] };

export type SelectionTransaction = TransactionBase<'select'> & {
  initial: readonly string[];
  selected: readonly string[];
  marquee: Frame | null;
};

export type SortTransaction<T> = TransactionBase<'sort'> & {
  itemId: string;
  label: string;
  from: SortPosition;
  to: SortPosition;
  initial: readonly SortableList<T>[];
  lists: readonly SortableList<T>[];
  frame: Frame | null;
};

export type WarpTransaction = TransactionBase<'warp'> & {
  corner?: Corner | undefined;
  initial: Warp;
  warp: Warp;
};

export type AnyTransaction<T = unknown> =
  | Transaction
  | SelectionTransaction
  | SortTransaction<T>
  | WarpTransaction;
