import { Surface, Transformer, useViewport } from 'frameable';
import type { SurfaceHandle } from 'frameable';
import { useRef, useState } from 'react';

export function Example() {
  const surface = useRef<SurfaceHandle>(null);
  const [viewport, setViewport] = useState({ zoom: 1, pan: { x: 0, y: 0 } });
  const [frame, setFrame] = useState({ x: 80, y: 80, width: 240, height: 160, rotation: 0 });
  const view = useViewport({
    viewport,
    onChange: setViewport,
    panOnDrag: 'background',
    surface,
  });
  const { zoom, pan } = viewport;

  return (
    <>
      <div className="toolbar">
        <button onClick={() => view.zoomTo(1, undefined, { duration: 200 })}>100%</button>
        <button onClick={() => view.fit(frame, { padding: 48, duration: 200 })}>Fit</button>
        <button onClick={() => view.reveal(frame, { padding: 48, duration: 200 })}>Reveal</button>
        {Math.round(zoom * 100)}%
      </div>
      <Surface ref={surface} viewport={viewport} className="canvas">
        <div
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: '0 0',
          }}
        >
          <Transformer frame={frame} onChange={setFrame} zoom={zoom} />
        </div>
      </Surface>
    </>
  );
}
