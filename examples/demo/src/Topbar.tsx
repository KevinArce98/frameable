import { useState } from 'react';
import type { ReactNode } from 'react';
import { version } from '../../../packages/react/package.json';
import {
  CheckIcon,
  CopyIcon,
  DocsIcon,
  DrawIcon,
  FitIcon,
  GithubIcon,
  HandIcon,
  MinusIcon,
  PlusIcon,
  RedoIcon,
  ResetIcon,
  UndoIcon,
} from './icons';

export type Tool = 'select' | 'draw' | 'hand';

const REPOSITORY = 'https://github.com/KevinArce98/frameable';
const INSTALL = 'npm i frameable';

function IconButton({
  label,
  title,
  className = '',
  pressed,
  disabled,
  onClick,
  children,
}: {
  label: string;
  title?: string;
  className?: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick: (isKeyboard: boolean) => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={`btn btn--icon ${className}`}
      aria-label={label}
      aria-pressed={pressed}
      title={title}
      disabled={disabled}
      onClick={event => onClick(event.detail === 0)}
    >
      {children}
    </button>
  );
}

function CopyInstall({ announce }: { announce: (message: string) => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(INSTALL);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
      announce('Install command copied');
    } catch {
      announce(`The browser did not copy it. Type ${INSTALL}`);
    }
  };
  return (
    <button type="button" className="btn btn--primary topbar__cta" onClick={copy}>
      {copied ? <CheckIcon /> : <CopyIcon />}
      <code>{INSTALL}</code>
    </button>
  );
}

export function Topbar({
  tool,
  onTool,
  onInsertShape,
  zoom,
  onStepZoom,
  onFit,
  onResetZoom,
  history,
  announce,
}: {
  tool: Tool;
  onTool: (tool: Tool) => void;
  onInsertShape: () => void;
  zoom: number;
  onStepZoom: (direction: 1 | -1) => void;
  onFit: () => void;
  onResetZoom: () => void;
  history: { undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean };
  announce: (message: string) => void;
}) {
  const toggle = (next: Tool) => onTool(tool === next ? 'select' : next);
  return (
    <header className="topbar">
      <h1 className="visually-hidden">Frameable demo</h1>
      <div className="brand">
        <img className="brand__mark" src={`${import.meta.env.BASE_URL}logo.svg`} alt="" />
        <span className="brand__name">frameable</span>
        <span className="pill">v{version}</span>
        <span className="brand__tagline">You own the geometry. Frameable owns the math.</span>
      </div>
      <div className="topbar__actions">
        <IconButton
          label="Draw a shape"
          title="Drag on the canvas to draw a shape, or click to place one (D)"
          pressed={tool === 'draw'}
          onClick={isKeyboard => (isKeyboard ? onInsertShape() : toggle('draw'))}
        >
          <DrawIcon />
        </IconButton>
        <IconButton
          label="Hand tool"
          title="Drag to move the canvas (H)"
          pressed={tool === 'hand'}
          onClick={() => toggle('hand')}
        >
          <HandIcon />
        </IconButton>
        <div className="zoom" role="group" aria-label="History">
          <IconButton label="Undo" onClick={history.undo} disabled={!history.canUndo}>
            <UndoIcon />
          </IconButton>
          <IconButton label="Redo" onClick={history.redo} disabled={!history.canRedo}>
            <RedoIcon />
          </IconButton>
        </div>
        <div className="zoom" role="group" aria-label="Viewport zoom">
          <IconButton label="Zoom out" className="zoom__step" onClick={() => onStepZoom(-1)}>
            <MinusIcon />
          </IconButton>
          <span className="zoom__value">{Math.round(zoom * 100)}%</span>
          <IconButton label="Zoom in" className="zoom__step" onClick={() => onStepZoom(1)}>
            <PlusIcon />
          </IconButton>
          <IconButton
            label="Zoom to fit"
            title="Zoom to the selection, or to every layer"
            onClick={onFit}
          >
            <FitIcon />
          </IconButton>
          <IconButton label="Reset zoom and pan" className="zoom__reset" onClick={onResetZoom}>
            <ResetIcon />
          </IconButton>
        </div>
        <a
          className="btn btn--icon topbar__docs"
          href={`${REPOSITORY}/blob/main/docs/api.md`}
          aria-label="API reference"
        >
          <DocsIcon />
        </a>
        <a className="btn btn--icon" href={REPOSITORY} aria-label="Source on GitHub">
          <GithubIcon />
        </a>
        <CopyInstall announce={announce} />
      </div>
    </header>
  );
}
