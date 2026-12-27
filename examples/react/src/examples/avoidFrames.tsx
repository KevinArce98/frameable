import { Surface, avoidFrames, toStyle, useFrame } from 'frameable';
import type { Frame } from 'frameable';
import { useState } from 'react';

const NEW_FRAME = { x: 80, y: 80, width: 120, height: 80, rotation: 0 };

type BoxProps = { frame: Frame; obstacles: Frame[]; onChange: (frame: Frame) => void };

function Box({ frame, obstacles, onChange }: BoxProps) {
  const box = useFrame({
    frame,
    onChange,
    constraints: { operations: ['move', 'resize'], minWidth: 40, minHeight: 40, obstacles },
  });

  return (
    <div {...box.getDragProps(box.getKeyboardProps({ className: 'box', style: toStyle(frame) }))}>
      <span {...box.getHandleProps('se', { className: 'handle handle--resize' })} />
    </div>
  );
}

export function Example() {
  const [frames, setFrames] = useState<Frame[]>([NEW_FRAME, { ...NEW_FRAME, x: 280, y: 160 }]);
  const add = () => setFrames([...frames, avoidFrames(NEW_FRAME, frames) ?? NEW_FRAME]);

  return (
    <Surface className="canvas">
      <div className="toolbar">
        <button onClick={add}>Add</button>
      </div>
      {frames.map((frame, index) => (
        <Box
          key={index}
          frame={frame}
          obstacles={frames.filter(other => other !== frame)}
          onChange={next => setFrames(frames.map(other => (other === frame ? next : other)))}
        />
      ))}
    </Surface>
  );
}
