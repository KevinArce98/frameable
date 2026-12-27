import { Surface, Transformer, useAnnouncer } from 'frameable';
import { useState } from 'react';

export function Example() {
  const [frame, setFrame] = useState({ x: 80, y: 80, width: 240, height: 160, rotation: 0 });
  const announcer = useAnnouncer();

  return (
    <Surface className="canvas">
      <Transformer frame={frame} onChange={setFrame} onTransaction={announcer.onTransaction}>
        Focus me and press the arrow keys
      </Transformer>
      <div {...announcer.getLiveRegionProps()} />
    </Surface>
  );
}
