import type { AnyTransaction } from 'frameable';
import { COMMAND } from './platform';

export type LogEntry = Pick<AnyTransaction, 'id' | 'kind' | 'phase' | 'source'> & {
  handle?: string | undefined;
};

export function TransactionLog({ transactions }: { transactions: readonly LogEntry[] }) {
  return (
    <section className="section">
      <h2 className="section__title">Transactions</h2>
      {transactions.length === 0 ? (
        <p className="empty">Drag, resize or rotate a layer to see the lifecycle here.</p>
      ) : (
        <ul className="log">
          {transactions.map(t => (
            <li key={`${t.id}-${t.phase}`}>
              <span className={`tag tag--${t.kind}`}>{t.kind}</span>
              <span className={`tag tag--${t.phase}`}>{t.phase}</span>
              <span>{t.source}</span>
              {t.handle && <span>{t.handle}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

type Key = string | { symbol: string; name: string };

const ARROWS: Key[] = [
  { symbol: '←', name: 'Left arrow' },
  { symbol: '→', name: 'Right arrow' },
  { symbol: '↑', name: 'Up arrow' },
  { symbol: '↓', name: 'Down arrow' },
];

const SHORTCUTS: { keys: Key[]; does: string }[] = [
  { keys: ARROWS, does: 'Nudge the focused layer, or the whole selection, by 1' },
  { keys: ['alt', ...ARROWS], does: 'Resize by 1' },
  { keys: [COMMAND, '[', ']'], does: 'Rotate by 1°' },
  { keys: ['shift'], does: 'Nudge by 10, keep ratio, 15° steps' },
  { keys: ['alt'], does: 'Drag a copy, or resize from the center' },
  { keys: [COMMAND], does: 'Hold while dragging to turn snapping off' },
  { keys: ['enter'], does: 'Start moving with the keyboard, Enter again to confirm' },
  { keys: ['space'], does: 'Select the focused layer, with shift to add or remove it' },
  { keys: [COMMAND, 'A'], does: 'Select every layer' },
  { keys: [COMMAND, 'D'], does: 'Duplicate the selection' },
  { keys: ['delete'], does: 'Delete the selection' },
  { keys: [COMMAND, 'Z'], does: 'Undo, with shift to redo' },
  { keys: [COMMAND, '+', '-', '0'], does: 'Zoom in, out and back to 100%' },
  { keys: ['D', 'H', 'V'], does: 'Draw, move the canvas, or select' },
  { keys: ['esc'], does: 'Cancel the current transaction, leave a tool, or clear the selection' },
];

function KeyCap({ value }: { value: Key }) {
  if (typeof value === 'string') return <kbd>{value}</kbd>;
  return (
    <kbd>
      <span aria-hidden="true">{value.symbol}</span>
      <span className="visually-hidden">{value.name}</span>
    </kbd>
  );
}

export function KeyboardShortcuts() {
  return (
    <section className="section section--keyboard">
      <h2 className="section__title">Keyboard</h2>
      <dl className="shortcuts">
        {SHORTCUTS.map(({ keys, does }) => (
          <div key={does}>
            <dt>
              {keys.map((key, index) => (
                <KeyCap key={index} value={key} />
              ))}
            </dt>
            <dd>{does}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
