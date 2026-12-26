import type { Constraints, Frame, Snapper, Transaction } from 'frameable-core';
import { Transformer, toFlipTransform, toStyle, toWarpedStyle, useFrame } from 'frameable';
import type { SelectionItemProps, UseFrameResult, UseGroupResult } from 'frameable';
import { useCallback, useEffect } from 'react';
import type { FocusEvent } from 'react';
import { createPortal } from 'react-dom';
import { formatMeasurement } from './format';
import { ImageIcon } from './icons';
import type { Item } from './items';

export type LayerActivity = Pick<UseFrameResult, 'guides' | 'transaction' | 'transform'>;

function LayerContent({ item }: { item: Item }) {
  const style = { transform: toFlipTransform(item.frame) };
  if (item.kind === 'shape') return <div className="layer__body" style={style} />;
  if (item.kind === 'image') {
    return (
      <div className="layer__body" style={style}>
        <ImageIcon size={32} />
      </div>
    );
  }
  if (item.kind === 'note') {
    return (
      <div className="layer__body" style={style}>
        <div className="layer__title">Sticky note</div>
        <p className="layer__text">Drag anywhere on the note. Rotate from the handle on top.</p>
      </div>
    );
  }
  return (
    <div className="layer__body" style={style}>
      <div className="layer__title">Pricing card</div>
      <p className="layer__text">Inputs inside a frame keep working.</p>
      <input
        className="layer__input"
        placeholder="Type here, no drag starts"
        aria-label="Example input inside a frame"
      />
      <button type="button" className="layer__cta">
        Buttons too
      </button>
    </div>
  );
}

export function Layer({
  item,
  selected,
  matched,
  showHandles,
  overlay,
  zoom,
  itemProps,
  group,
  pinch,
  constraints,
  snap,
  inertia,
  onChange,
  onTransaction,
  onDuplicate,
  onActivity,
}: {
  item: Item;
  selected: boolean;
  matched: boolean;
  showHandles: boolean;
  overlay: Element | null;
  zoom: number;
  itemProps: SelectionItemProps;
  group: UseGroupResult | null;
  pinch: Transaction | null;
  constraints: Constraints;
  snap: Snapper[];
  inertia: boolean;
  onChange: (id: string, frame: Frame) => void;
  onTransaction: (transaction: Transaction) => void;
  onDuplicate: (copies: { id: string; initial: Frame }[]) => void;
  onActivity: (id: string, activity: LayerActivity) => void;
}) {
  const change = useCallback((frame: Frame) => onChange(item.id, frame), [item.id, onChange]);
  const own = useFrame({
    frame: item.frame,
    onChange: change,
    onTransaction,
    onDuplicate: ({ initial }) => onDuplicate([{ id: item.id, initial }]),
    constraints,
    snap,
    inertia,
    label: item.name,
  });

  const { transaction, guides, transform } = own;
  useEffect(
    () => onActivity(item.id, { transaction, guides, transform }),
    [item.id, transaction, guides, transform, onActivity]
  );

  const drag = (group ?? own).getDragProps();
  const ownKeyboard = own.getKeyboardProps();
  const groupKeyboard = group?.getKeyboardProps();
  const keyboard = groupKeyboard && {
    ...groupKeyboard,
    'aria-label': `${item.name}, moves with the selection`,
    onBlur: (event: FocusEvent<Element>) => {
      ownKeyboard.onBlur(event);
      groupKeyboard.onBlur(event);
    },
  };

  const live = pinch ?? transaction;
  const badge = live?.phase === 'update' ? formatMeasurement(live) : null;

  return (
    <div
      className={`layer layer--${item.kind}`}
      data-selected={selected}
      data-matched={matched}
      data-active={live !== null}
      {...drag}
      {...(keyboard ?? ownKeyboard)}
      {...itemProps}
      tabIndex={showHandles ? -1 : 0}
      style={{ ...toWarpedStyle(item.frame, item.warp), ...drag.style }}
    >
      <LayerContent item={item} />
      {overlay &&
        createPortal(
          <>
            {showHandles && <Transformer controller={own} draggable={false} zoom={zoom} />}
            {badge && (
              <div style={{ ...toStyle(item.frame), pointerEvents: 'none' }}>
                <span
                  className="badge"
                  style={{ transform: `translateX(-50%) rotate(${-item.frame.rotation}deg)` }}
                >
                  {badge}
                </span>
              </div>
            )}
          </>,
          overlay
        )}
    </div>
  );
}
