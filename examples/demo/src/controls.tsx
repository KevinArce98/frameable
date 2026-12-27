import type { Alignment } from 'frameable-core';
import { useState } from 'react';
import type { ChangeEvent } from 'react';
import { round } from './format';
import {
  AlignBottomIcon,
  AlignCenterIcon,
  AlignLeftIcon,
  AlignMiddleIcon,
  AlignRightIcon,
  AlignTopIcon,
  BringToFrontIcon,
  DistributeHorizontalIcon,
  DistributeVerticalIcon,
  SendToBackIcon,
} from './icons';

export type Axis = 'x' | 'y';

const ALIGNMENTS = [
  { alignment: 'left', label: 'Align left', Icon: AlignLeftIcon },
  { alignment: 'center', label: 'Align horizontal centers', Icon: AlignCenterIcon },
  { alignment: 'right', label: 'Align right', Icon: AlignRightIcon },
  { alignment: 'top', label: 'Align top', Icon: AlignTopIcon },
  { alignment: 'middle', label: 'Align vertical centers', Icon: AlignMiddleIcon },
  { alignment: 'bottom', label: 'Align bottom', Icon: AlignBottomIcon },
] as const;

const DISTRIBUTIONS = [
  { axis: 'x', label: 'Distribute horizontally', Icon: DistributeHorizontalIcon },
  { axis: 'y', label: 'Distribute vertically', Icon: DistributeVerticalIcon },
] as const;

const MIN_TO_DISTRIBUTE = 3;

export function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="toggle">
      <span className="toggle__label">
        <span>{label}</span>
        <span className="toggle__hint">{hint}</span>
      </span>
      <span className="switch">
        <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
        <span className="switch__track" />
      </span>
    </label>
  );
}

export function NumberField({
  label,
  name,
  value,
  min,
  onChange,
  wide,
}: {
  label: string;
  name: string;
  value: number;
  min?: number;
  onChange: (value: number) => void;
  wide?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const isBelowMin = (text: string) => min !== undefined && Number(text) < min;

  const edit = (text: string) => {
    setDraft(text);
    if (text !== '' && !isBelowMin(text)) onChange(Number(text));
  };

  const settle = () => {
    if (draft && min !== undefined && isBelowMin(draft)) onChange(min);
    setDraft(null);
  };

  return (
    <label className={`field${wide ? ' field--wide' : ''}`}>
      <span className="field__label">{label}</span>
      <input
        type="number"
        name={name}
        min={min}
        value={draft ?? round(value, 1)}
        onChange={(e: ChangeEvent<HTMLInputElement>) => edit(e.target.value)}
        onBlur={settle}
        onKeyDown={e => {
          if (e.key === 'Enter') settle();
        }}
      />
    </label>
  );
}

export function ArrangeButtons({
  count,
  onAlign,
  onDistribute,
}: {
  count: number;
  onAlign: (alignment: Alignment) => void;
  onDistribute: (axis: Axis) => void;
}) {
  const canDistribute = count >= MIN_TO_DISTRIBUTE;
  return (
    <div className="arrange">
      <div className="arrange__group arrange__group--align" role="group" aria-label="Align">
        {ALIGNMENTS.map(({ alignment, label, Icon }) => (
          <button
            key={alignment}
            type="button"
            className="btn btn--icon"
            aria-label={label}
            title={label}
            onClick={() => onAlign(alignment)}
          >
            <Icon />
          </button>
        ))}
      </div>
      <div
        className="arrange__group arrange__group--distribute"
        role="group"
        aria-label="Distribute"
      >
        {DISTRIBUTIONS.map(({ axis, label, Icon }) => (
          <button
            key={axis}
            type="button"
            className="btn btn--icon"
            aria-label={label}
            title={canDistribute ? label : `${label} (needs ${MIN_TO_DISTRIBUTE} layers)`}
            disabled={!canDistribute}
            onClick={() => onDistribute(axis)}
          >
            <Icon />
          </button>
        ))}
      </div>
    </div>
  );
}

export function OrderButtons({ onMove }: { onMove: (end: 'front' | 'back') => void }) {
  return (
    <div className="arrange__group" role="group" aria-label="Order">
      <button
        type="button"
        className="btn btn--icon"
        aria-label="Bring to front"
        title="Bring to front"
        onClick={() => onMove('front')}
      >
        <BringToFrontIcon />
      </button>
      <button
        type="button"
        className="btn btn--icon"
        aria-label="Send to back"
        title="Send to back"
        onClick={() => onMove('back')}
      >
        <SendToBackIcon />
      </button>
    </div>
  );
}
