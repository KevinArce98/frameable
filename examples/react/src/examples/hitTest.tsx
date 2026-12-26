import { Surface, hitTest, screenToSurface, toStyle } from 'frameable';
import type { SurfaceHandle } from 'frameable';
import { useRef, useState } from 'react';

const items = [
  { id: 'Back', frame: { x: 80, y: 80, width: 240, height: 160, rotation: 0 } },
  { id: 'Middle', frame: { x: 200, y: 160, width: 240, height: 160, rotation: 20 } },
  { id: 'Front', frame: { x: 320, y: 100, width: 160, height: 160, rotation: 45 } },
];

export function Example() {
  const surface = useRef<SurfaceHandle>(null);
  const [hits, setHits] = useState<string[]>([]);

  return (
    <Surface
      ref={surface}
      className="canvas"
      onPointerMove={({ clientX, clientY }) => {
        if (!surface.current) return;
        const point = screenToSurface({ x: clientX, y: clientY }, surface.current.getMatrix());
        setHits(hitTest(items, point, item => item.frame).map(({ id }) => id));
      }}
    >
      {items.map(({ id, frame }) => (
        <div key={id} className="box" style={toStyle(frame)} data-selected={hits.includes(id)} />
      ))}
      <output className="toolbar">{hits.join(' over ') || 'Nothing here'}</output>
    </Surface>
  );
}
