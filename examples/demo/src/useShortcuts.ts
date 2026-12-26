import { useEffect } from 'react';
import type { Tool } from './Topbar';

const TOOLS: Record<string, Tool> = { d: 'draw', h: 'hand', v: 'select', escape: 'select' };

type Shortcuts = {
  undo: () => void;
  redo: () => void;
  duplicate: () => void;
  remove: () => void;
  pickTool: (tool: Tool) => void;
};

function isTyping({ target }: KeyboardEvent): boolean {
  return target instanceof HTMLInputElement && target.type !== 'checkbox';
}

export function useShortcuts(shortcuts: Shortcuts) {
  useEffect(() => {
    const { undo, redo, duplicate, remove, pickTool } = shortcuts;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || isTyping(event)) return;
      const key = event.key.toLowerCase();
      const withCommand: Record<string, () => void> = {
        z: event.shiftKey ? redo : undo,
        d: duplicate,
      };
      const alone: Record<string, () => void> = { delete: remove, backspace: remove };
      const isCommand = event.metaKey || event.ctrlKey;
      const act = (isCommand ? withCommand : alone)[key];
      if (act) {
        event.preventDefault();
        act();
        return;
      }
      const tool = TOOLS[key];
      if (tool && !isCommand && !event.shiftKey) pickTool(tool);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shortcuts]);
}
