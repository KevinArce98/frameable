import { Surface, Transformer, alignFrames, toStyle, useGroup, useSelection } from 'frameable';
import type { GroupUpdate, SurfaceHandle } from 'frameable';
import { useRef, useState } from 'react';

const initialItems = [
  { id: 'a', frame: { x: 80, y: 80, width: 120, height: 80, rotation: 0 } },
  { id: 'b', frame: { x: 260, y: 140, width: 100, height: 100, rotation: 0 } },
  { id: 'c', frame: { x: 120, y: 280, width: 160, height: 60, rotation: 0 } },
];

export function Example() {
  const surface = useRef<SurfaceHandle>(null);
  const [items, setItems] = useState(initialItems);
  const [selected, setSelected] = useState(['a', 'b']);

  const update = (updates: GroupUpdate[]) =>
    setItems(current =>
      current.map(item => ({ ...item, ...updates.find(({ id }) => id === item.id) }))
    );

  const selection = useSelection({
    items,
    selected,
    onChange: setSelected,
    getFrame: item => item.frame,
    surface,
  });
  const group = useGroup({
    items: items.filter(item => selected.includes(item.id)),
    getFrame: item => item.frame,
    onChange: update,
    surface,
  });

  return (
    <>
      <div className="toolbar">
        <button onClick={() => group.arrange(frames => alignFrames(frames, 'left'))}>
          Align left
        </button>
      </div>
      <Surface ref={surface} {...selection.getSurfaceProps({ className: 'canvas' })}>
        {items.map(item => {
          const isSelected = selected.includes(item.id);
          const props = selection.getItemProps(item, {
            className: 'box',
            style: toStyle(item.frame),
          });
          return (
            <div
              key={item.id}
              {...(isSelected ? group.getDragProps(props) : props)}
              data-selected={isSelected}
            />
          );
        })}
        <Transformer {...group.getTransformerProps()} draggable={false} />
        {selection.marquee && <div className="marquee" style={toStyle(selection.marquee)} />}
      </Surface>
    </>
  );
}
