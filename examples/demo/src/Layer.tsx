import { HANDLES, handleCursor } from 'frameable-core';
import type { Constraints, Frame, Guide, Snapper, Transaction } from 'frameable-core';
import { toWarpedStyle, useFrame } from 'frameable';
import type { FrameController, PinchController, SelectionItemProps } from 'frameable';
import { useCallback, useEffect } from 'react';
import type { FocusEvent } from 'react';
import { formatMeasurement } from './format';
import { ImageIcon } from './icons';
import type { Item } from './items';

export type LayerActivity = PinchController & { guides: Guide[] };

function LayerContent({ item }: { item: Item }) {
  if (item.kind === 'image') {
    return (
      <div className="layer__body">
        <ImageIcon size={32} />
      </div>
    );
  }
  if (item.kind === 'note') {
    return (
      <div className="layer__body">
        <div className="layer__title">Sticky note</div>
        <p className="layer__text">Drag anywhere on the note. Rotate from the handle on top.</p>
      </div>
    );
  }
  return (
    <div className="layer__body">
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
  showHandles,
  itemProps,
  group,
  pinch,
  constraints,
  snap,
  inertia,
  onChange,
  onTransaction,
  onActivity,
}: {
  item: Item;
  selected: boolean;
  showHandles: boolean;
  itemProps: SelectionItemProps;
  group: FrameController | null;
  pinch: Transaction | null;
  constraints: Constraints;
  snap: Snapper[];
  inertia: boolean;
  onChange: (id: string, frame: Frame) => void;
  onTransaction: (transaction: Transaction) => void;
  onActivity: (id: string, activity: LayerActivity) => void;
}) {
  const change = useCallback((frame: Frame) => onChange(item.id, frame), [item.id, onChange]);
  const own = useFrame({
    frame: item.frame,
    onChange: change,
    onTransaction,
    constraints,
    snap,
    inertia,
    label: item.name,
  });

  const { cancel, transaction, guides } = own;
  useEffect(
    () => onActivity(item.id, { cancel, transaction, guides }),
    [item.id, cancel, transaction, guides, onActivity]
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
      data-active={live !== null}
      {...drag}
      {...(keyboard ?? ownKeyboard)}
      {...itemProps}
      style={{ ...toWarpedStyle(item.frame, item.warp), ...drag.style }}
    >
      <LayerContent item={item} />
      {showHandles &&
        HANDLES.map(handle => {
          const props = own.getHandleProps(handle);
          const cursor = handleCursor(handle, item.frame.rotation);
          return (
            <span key={handle} className="handle" {...props} style={{ ...props.style, cursor }} />
          );
        })}
      {showHandles && <span className="rotate" {...own.getRotateProps()} />}
      {badge && (
        <span
          className="badge"
          style={{ transform: `translateX(-50%) rotate(${-item.frame.rotation}deg)` }}
        >
          {badge}
        </span>
      )}
    </div>
  );
}
