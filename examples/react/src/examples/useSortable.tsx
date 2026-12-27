import { Surface, arrangeFrames, toStyle, useSortable } from 'frameable';
import type { SurfaceHandle } from 'frameable';
import { useRef, useState } from 'react';

const COLUMN = { x: 80, y: 80, width: 200, height: 400, rotation: 0 };

export function Example() {
  const surface = useRef<SurfaceHandle>(null);
  const [tasks, setTasks] = useState([{ id: 'Plan' }, { id: 'Build' }, { id: 'Ship' }]);
  const frames = arrangeFrames(
    tasks.map(() => ({ width: 200, height: 48 })),
    { x: COLUMN.x, y: COLUMN.y, gap: 8 }
  );
  const frameOf = (id: string) => frames[tasks.findIndex(task => task.id === id)] ?? COLUMN;

  const list = useSortable({
    lists: [{ id: 'tasks', items: tasks, frame: COLUMN, label: 'Tasks' }],
    getFrame: task => frameOf(task.id),
    onChange: ([next]) => next && setTasks([...next.items]),
    pressDelay: 200,
    surface,
  });

  return (
    <Surface ref={surface} className="canvas">
      <div {...list.getListProps('tasks', { style: toStyle(COLUMN) })} />
      {tasks.map(task => {
        const dragged = list.activeId === task.id ? list.draggedFrame : null;
        const style = toStyle(dragged ?? frameOf(task.id));
        return (
          <div key={task.id} {...list.getItemProps(task, { className: 'box', style })}>
            {task.id}
          </div>
        );
      })}
    </Surface>
  );
}
