import type { Constraints, Frame, Transaction, Warp } from 'frameable-core';
import { CORNERS, Transformer, useWarp } from 'frameable';
import type { WarpTransaction } from 'frameable';
import { useCallback } from 'react';
import { NumberField } from './controls';
import type { Item } from './items';

const MAX_SKEW = 40;

const limited = (degrees: number) => Math.min(Math.max(degrees, -MAX_SKEW), MAX_SKEW);

type ShapeHandlers = {
  item: Item;
  onChange: (id: string, frame: Frame) => void;
  onWarp: (id: string, warp: Warp) => void;
};

export function Distort({
  item: { id, name, frame, warp },
  zoom,
  constraints,
  onChange,
  onWarp,
  onTransaction,
  onWarpTransaction,
}: ShapeHandlers & {
  zoom: number;
  constraints: Constraints;
  onTransaction: (transaction: Transaction) => void;
  onWarpTransaction: (transaction: WarpTransaction) => void;
}) {
  const change = useCallback((next: Frame) => onChange(id, next), [id, onChange]);
  const { corners, getCornerProps } = useWarp({
    frame,
    warp,
    onChange: next => onWarp(id, next),
    onTransaction: onWarpTransaction,
  });

  return (
    <>
      <Transformer
        frame={frame}
        onChange={change}
        onTransaction={onTransaction}
        constraints={constraints}
        label={`${name}, frame`}
        zoom={zoom}
        skew
        handles={[]}
        rotate={false}
        draggable={false}
      />
      {CORNERS.map((corner, index) => {
        const props = getCornerProps(corner);
        const position = corners[index];
        return (
          <span
            key={corner}
            className="corner"
            {...props}
            style={{ ...props.style, left: position?.x, top: position?.y }}
          />
        );
      })}
    </>
  );
}

export function ShapeFields({ item: { id, frame, warp }, onChange, onWarp }: ShapeHandlers) {
  const { skewX = 0, skewY = 0 } = frame;
  const isDistorted = skewX !== 0 || skewY !== 0 || Object.keys(warp ?? {}).length > 0;
  return (
    <>
      <NumberField
        label="SX°"
        name="skewX"
        value={skewX}
        onChange={next => onChange(id, { ...frame, skewX: limited(next) })}
      />
      <NumberField
        label="SY°"
        name="skewY"
        value={skewY}
        onChange={next => onChange(id, { ...frame, skewY: limited(next) })}
      />
      <button
        type="button"
        className="btn shape-reset"
        disabled={!isDistorted}
        onClick={() => {
          onChange(id, { ...frame, skewX: 0, skewY: 0 });
          onWarp(id, {});
        }}
      >
        Reset the shape
      </button>
    </>
  );
}
