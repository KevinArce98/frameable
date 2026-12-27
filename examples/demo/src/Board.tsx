import type { Frame } from 'frameable-core';
import { arrangeFrames, describeSort, toStyle, useSortable } from 'frameable';
import type { SortDirection, SortTransaction, SortableList } from 'frameable';
import { useMemo, useState } from 'react';
import type { CSSProperties } from 'react';

type Card = { id: string; title: string };

type BoardList = SortableList<Card> & { frame: Frame; label: string };

type ListLayout = { label: string; direction: SortDirection; columns: number; frame: Frame };

const CARD = { width: 140, height: 44 };
const GAP = 12;
const PADDING = 12;
const HEADER = 32;
const MOST_PINNED = 3;

export const BOARD: Frame = { x: 752, y: 48, width: 516, height: 504, rotation: 0 };

const LAYOUTS: Record<string, ListLayout> = {
  pinned: {
    label: 'Pinned',
    direction: 'horizontal',
    columns: Infinity,
    frame: { x: 752, y: 48, width: 516, height: 100, rotation: 0 },
  },
  todo: {
    label: 'To do',
    direction: 'vertical',
    columns: 1,
    frame: { x: 752, y: 164, width: 164, height: 388, rotation: 0 },
  },
  ideas: {
    label: 'Ideas',
    direction: 'grid',
    columns: 2,
    frame: { x: 932, y: 164, width: 336, height: 388, rotation: 0 },
  },
};

const card = (title: string): Card => ({ id: title.toLowerCase().replaceAll(' ', '-'), title });

const initialLists = [
  { id: 'pinned', items: [card('Roadmap')] },
  { id: 'todo', items: [card('Write docs'), card('Fix zoom'), card('Ship it')] },
  { id: 'ideas', items: [card('Dark mode'), card('Plugins'), card('Templates')] },
];

function layoutOf(id: string): ListLayout {
  const layout = LAYOUTS[id];
  if (!layout) throw new Error(`Unknown list ${id}`);
  return layout;
}

function framesOf({ frame, items }: BoardList, columns: number): [string, Frame][] {
  const perRow = Math.min(columns, Math.max(items.length, 1));
  const room = (frame.width - 2 * PADDING + GAP) / perRow - GAP;
  const width = Math.min(CARD.width, room);
  const frames = arrangeFrames(
    items.map(() => ({ ...CARD, width })),
    { x: frame.x + PADDING, y: frame.y + HEADER + PADDING, columns, gap: GAP }
  );
  return items.flatMap(({ id }, index) => {
    const cardFrame = frames[index];
    return cardFrame ? [[id, cardFrame]] : [];
  });
}

export function Board({
  zoom,
  announce,
  onTransaction,
}: {
  zoom: number;
  announce: (message: string) => void;
  onTransaction: (transaction: SortTransaction<Card>) => void;
}) {
  const [contents, setContents] = useState<SortableList<Card>[]>(initialLists);
  const lists = useMemo<BoardList[]>(
    () =>
      contents.map(list => {
        const { label, direction, frame } = layoutOf(list.id);
        return { ...list, label, direction, frame };
      }),
    [contents]
  );
  const frames = useMemo(
    () => new Map(lists.flatMap(list => framesOf(list, layoutOf(list.id).columns))),
    [lists]
  );
  const getFrame = ({ id }: Card) => frames.get(id) ?? { x: 0, y: 0, ...CARD, rotation: 0 };

  const pinned = lists.find(({ id }) => id === 'pinned')?.items ?? [];

  const { activeId, draggedFrame, transaction, getItemProps, getListProps } = useSortable<Card>({
    lists,
    getFrame,
    getLabel: ({ title }) => title,
    canDrop: ({ item, to }) =>
      to.list !== 'pinned' || pinned.filter(({ id }) => id !== item.id).length < MOST_PINNED,
    onChange: setContents,
    onTransaction: next => {
      onTransaction(next);
      const message = describeSort(next);
      if (message) announce(message);
    },
  });

  const stableOrder = (transaction?.initial ?? lists).flatMap(({ items }) => items);

  return (
    <div className="board" style={{ '--zoom': zoom } as CSSProperties}>
      {lists.map(({ id, label, frame, items }) => (
        <div
          key={id}
          {...getListProps(id)}
          className="board__list"
          data-target={transaction?.to.list === id}
          style={toStyle(frame)}
        >
          {label}{' '}
          <span className="board__count">
            {items.length}
            {id === 'pinned' && ` of ${MOST_PINNED}`}
          </span>
        </div>
      ))}
      {stableOrder.map(item => {
        const props = getItemProps(item);
        const dragged = activeId === item.id ? draggedFrame : null;
        return (
          <div
            key={item.id}
            className="board__card"
            {...props}
            style={{
              ...toStyle(dragged ?? getFrame(item)),
              ...props.style,
              ...(dragged ? { transition: 'none' } : {}),
            }}
          >
            {item.title}
          </div>
        );
      })}
    </div>
  );
}
