import {
  Surface,
  center,
  containsPoint,
  toChildSpace,
  toParentSpace,
  toStyle,
  useFrame,
} from 'frameable';
import type { SurfaceHandle, Transaction } from 'frameable';
import { useRef, useState } from 'react';

export function Example() {
  const canvas = useRef<SurfaceHandle>(null);
  const inside = useRef<SurfaceHandle>(null);
  const [parent, setParent] = useState({ x: 260, y: 120, width: 300, height: 220, rotation: 15 });
  const [item, setItem] = useState({
    isNested: false,
    frame: { x: 60, y: 80, width: 100, height: 60, rotation: 0 },
  });

  const changeParent = ({ phase, frame }: Transaction) => {
    if (phase !== 'end') return;
    const outer = item.isNested ? toParentSpace(frame, parent) : frame;
    const isNested = containsPoint(parent, center(outer));
    setItem({ isNested, frame: isNested ? toChildSpace(outer, parent) : outer });
  };

  const container = useFrame({ frame: parent, onChange: setParent, surface: canvas });
  const box = useFrame({
    frame: item.frame,
    onChange: frame => setItem({ ...item, frame }),
    onTransaction: changeParent,
    surface: item.isNested ? inside : canvas,
  });
  const child = (
    <div {...box.getDragProps({ className: 'box', style: toStyle(item.frame) })}>Item</div>
  );

  return (
    <Surface ref={canvas} className="canvas">
      <Surface
        ref={inside}
        {...container.getDragProps({ className: 'container', style: toStyle(parent) })}
      >
        {item.isNested && child}
        <span {...container.getRotateProps({ className: 'handle handle--rotate' })} />
      </Surface>
      {!item.isNested && child}
    </Surface>
  );
}
