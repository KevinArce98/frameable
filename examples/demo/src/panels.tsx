import type { Transaction } from 'frameable-core';
import type { SortTransaction, WarpTransaction } from 'frameable';

export type LogEntry = Pick<Transaction, 'id' | 'phase' | 'source'> & {
  kind: Transaction['kind'] | WarpTransaction['kind'] | SortTransaction<unknown>['kind'];
  handle?: string;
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

export function KeyboardShortcuts() {
  return (
    <section className="section">
      <h2 className="section__title">Keyboard</h2>
      <dl className="shortcuts">
        <dt>
          <kbd>←</kbd>
          <kbd>→</kbd>
          <kbd>↑</kbd>
          <kbd>↓</kbd>
        </dt>
        <dd>Nudge the focused layer, or the whole selection, by 1</dd>
        <dt>
          <kbd>space</kbd>
        </dt>
        <dd>Select the focused layer, with shift to add or remove it</dd>
        <dt>
          <kbd>⌘</kbd>
          <kbd>A</kbd>
        </dt>
        <dd>Select every layer</dd>
        <dt>
          <kbd>enter</kbd>
        </dt>
        <dd>Start moving with the keyboard, Enter again to confirm</dd>
        <dt>
          <kbd>shift</kbd>
        </dt>
        <dd>Nudge by 10, keep ratio, 15° steps</dd>
        <dt>
          <kbd>alt</kbd>
        </dt>
        <dd>Drag a copy, or resize from the center</dd>
        <dt>
          <kbd>⌘</kbd>
        </dt>
        <dd>Hold while dragging to turn snapping off</dd>
        <dt>
          <kbd>⌘</kbd>
          <kbd>[</kbd>
          <kbd>]</kbd>
        </dt>
        <dd>Rotate by 1°</dd>
        <dt>
          <kbd>⌘</kbd>
          <kbd>+</kbd>
          <kbd>-</kbd>
          <kbd>0</kbd>
        </dt>
        <dd>Zoom in, out and back to 100%</dd>
        <dt>
          <kbd>esc</kbd>
        </dt>
        <dd>Cancel the current transaction, or clear the selection</dd>
      </dl>
    </section>
  );
}
