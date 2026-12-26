import { Surface, toStyle, useDraw } from 'frameable';
import type { Frame, SurfaceHandle } from 'frameable';
import { useRef, useState } from 'react';

export function Example() {
  const surface = useRef<SurfaceHandle>(null);
  const [frames, setFrames] = useState<Frame[]>([]);
  const draw = useDraw({ onDraw: frame => setFrames([...frames, frame]), surface });

  return (
    <Surface ref={surface} {...draw.getDrawProps({ className: 'canvas' })}>
      {frames.map((frame, index) => (
        <div key={index} className="box" style={toStyle(frame)} />
      ))}
      {draw.frame && <div className="marquee" style={toStyle(draw.frame)} />}
    </Surface>
  );
}
