import { CORNERS, Surface, toWarpedStyle, useWarp } from 'frameable';
import type { SurfaceHandle, Warp } from 'frameable';
import { useRef, useState } from 'react';

const frame = { x: 120, y: 120, width: 240, height: 160, rotation: 0 };

export function Example() {
  const surface = useRef<SurfaceHandle>(null);
  const [warp, setWarp] = useState<Warp>({});
  const { corners, getCornerProps } = useWarp({ frame, warp, onChange: setWarp, surface });

  return (
    <Surface ref={surface} className="canvas">
      <div className="box" style={toWarpedStyle(frame, warp)}>
        Pull a corner
      </div>
      {CORNERS.map((corner, index) => (
        <span
          key={corner}
          {...getCornerProps(corner, {
            className: 'handle handle--corner',
            style: { left: corners[index]?.x, top: corners[index]?.y },
          })}
        />
      ))}
    </Surface>
  );
}
