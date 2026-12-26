import { Guides, Surface, snapToFrames, snapToSizes, toStyle, useFrame } from 'frameable';
import { useState } from 'react';

const OTHER = { x: 360, y: 200, width: 120, height: 120, rotation: 0 };
const snap = [snapToSizes([OTHER]), snapToFrames([OTHER])];

function Box() {
  const [frame, setFrame] = useState({ x: 80, y: 120, width: 200, height: 120, rotation: 0 });
  const box = useFrame({
    frame,
    onChange: setFrame,
    constraints: { minWidth: 40, minHeight: 40 },
    snap,
    label: 'Box',
  });

  return (
    <>
      <div {...box.getDragProps(box.getKeyboardProps({ className: 'box', style: toStyle(frame) }))}>
        <span {...box.getHandleProps('se', { className: 'handle handle--resize' })} />
        <span {...box.getRotateProps({ className: 'handle handle--rotate' })} />
      </div>
      <Guides guides={box.guides} />
    </>
  );
}

export function Example() {
  return (
    <Surface className="canvas">
      <div className="box" style={toStyle(OTHER)} />
      <Box />
    </Surface>
  );
}
