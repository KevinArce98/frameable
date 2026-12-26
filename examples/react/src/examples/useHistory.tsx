import { Surface, Transformer, useHistory } from 'frameable';
import { useState } from 'react';

export function Example() {
  const [frame, setFrame] = useState({ x: 80, y: 80, width: 240, height: 160, rotation: 0 });
  const history = useHistory({ value: frame, onChange: setFrame });

  return (
    <>
      <div className="toolbar">
        <button onClick={history.undo} disabled={!history.canUndo}>
          Undo
        </button>
        <button onClick={history.redo} disabled={!history.canRedo}>
          Redo
        </button>
      </div>
      <Surface className="canvas">
        <Transformer frame={frame} onChange={setFrame} onTransaction={history.onTransaction} />
      </Surface>
    </>
  );
}
