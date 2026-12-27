import { Surface, toStyle, useSelection } from 'frameable';
import type { SurfaceHandle } from 'frameable';
import { useRef, useState } from 'react';

const items = [80, 220, 360].map(x => ({
  id: `item-${x}`,
  frame: { x, y: 120, width: 100, height: 100, rotation: 0 },
}));

export function Example() {
  const surface = useRef<SurfaceHandle>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const { marquee, getItemProps, getSurfaceProps } = useSelection({
    items,
    selected,
    onChange: setSelected,
    getFrame: item => item.frame,
    surface,
  });

  return (
    <Surface ref={surface} {...getSurfaceProps({ className: 'canvas' })}>
      {items.map(item => (
        <div
          key={item.id}
          {...getItemProps(item, { className: 'box', style: toStyle(item.frame), tabIndex: 0 })}
          data-selected={selected.includes(item.id)}
        />
      ))}
      {marquee && <div className="marquee" style={toStyle(marquee)} />}
    </Surface>
  );
}
