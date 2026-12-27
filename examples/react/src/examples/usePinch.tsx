import { Guides, Surface, snapToFrames, toStyle, usePinch } from 'frameable';
import type { SurfaceHandle } from 'frameable';
import { useRef, useState } from 'react';

const OTHER = { x: 40, y: 420, width: 120, height: 120, rotation: 0 };
const snap = snapToFrames([OTHER]);

export function Example() {
  const surface = useRef<SurfaceHandle>(null);
  const [frame, setFrame] = useState({ x: 80, y: 120, width: 200, height: 140, rotation: 0 });
  const pinch = usePinch({ frame, onChange: setFrame, snap, surface });

  return (
    <Surface ref={surface} {...pinch.getPinchProps({ className: 'canvas' })}>
      <div className="box" style={toStyle(OTHER)} />
      <div className="box" style={toStyle(frame)}>
        Use two fingers
      </div>
      <Guides guides={pinch.guides} />
    </Surface>
  );
}
