import type { Constraints, Frame, Transaction, Warp } from 'frameable-core';
import { CORNERS, Transformer, useFrame, useWarp } from 'frameable';
import type { PinchController, WarpTransaction } from 'frameable';
import { useCallback, useEffect } from 'react';
import { NumberField } from './controls';
import type { Item } from './items';

const MAX_SKEW = 40;

const limited = (degrees: number) => Math.min(Math.max(degrees, -MAX_SKEW), MAX_SKEW);

type ShapeProps = { item: Item; onWarp: (id: string, warp: Warp) => void };

export function Distort({
  item: { id, name, frame, warp },
  zoom,
  constraints,
  onChange,
  onWarp,
  onTransaction,
  onWarpTransaction,
  onActivity,
}: ShapeProps & {
  zoom: number;
  constraints: Constraints;
  onChange: (id: string, frame: Frame) => void;
  onTransaction: (transaction: Transaction) => void;
  onWarpTransaction: (transaction: WarpTransaction) => void;
  onActivity: (controllers: readonly PinchController[]) => void;
}) {
  const change = useCallback((next: Frame) => onChange(id, next), [id, onChange]);
  const slant = useFrame({
    frame,
    onChange: change,
    onTransaction,
    constraints,
    label: `${name}, frame`,
  });
  const {
    corners,
    getCornerProps,
    cancel: cancelWarp,
  } = useWarp({
    frame,
    warp,
    onChange: next => onWarp(id, next),
    onTransaction: onWarpTransaction,
  });

  const { cancel: cancelSlant, transaction } = slant;
  useEffect(
    () => onActivity([{ cancel: cancelWarp }, { cancel: cancelSlant, transaction }]),
    [cancelWarp, cancelSlant, transaction, onActivity]
  );
  useEffect(() => () => onActivity([]), [onActivity]);

  return (
    <>
      <Transformer
        controller={slant}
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

export function ShapeFields({
  item: { id, frame, warp },
  onEdit,
  onWarp,
}: ShapeProps & { onEdit: (changes: Partial<Frame>) => void }) {
  const { skewX = 0, skewY = 0 } = frame;
  const isDistorted = skewX !== 0 || skewY !== 0 || Object.keys(warp ?? {}).length > 0;
  return (
    <>
      <NumberField
        label="SX°"
        name="skewX"
        value={skewX}
        onChange={next => onEdit({ skewX: limited(next) })}
      />
      <NumberField
        label="SY°"
        name="skewY"
        value={skewY}
        onChange={next => onEdit({ skewY: limited(next) })}
      />
      <button
        type="button"
        className="btn shape-reset"
        disabled={!isDistorted}
        onClick={() => {
          onEdit({ skewX: 0, skewY: 0 });
          onWarp(id, {});
        }}
      >
        Reset the shape
      </button>
    </>
  );
}
