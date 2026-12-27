import { fireEvent, render, screen } from '@testing-library/react';
import { Profiler, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { HANDLES, Transformer, handleCursor, snapToFrames, useGroup } from '../src';
import type { Constraints, Frame, Guide, Operation, TransformerProps } from '../src';
import { nextFrame, pointer } from './helpers';

const { readFileSync } = await vi.importActual<{
  readFileSync: (path: string, encoding: 'utf8') => string;
}>('node:fs');

const start: Frame = { x: 10, y: 20, width: 100, height: 50, rotation: 0 };

type StandaloneOptions = Partial<Extract<TransformerProps, { controller?: undefined }>>;

function Standalone({ onChange, ...props }: StandaloneOptions) {
  const [frame, setFrame] = useState(start);
  return (
    <Transformer
      frame={frame}
      onChange={next => {
        setFrame(next);
        onChange?.(next);
      }}
      {...props}
    />
  );
}

const items = [{ id: 'a', frame: start }];

function Grouped({ constraints }: { constraints: Constraints }) {
  const group = useGroup({ items, getFrame: item => item.frame, onChange: () => {}, constraints });
  return <Transformer {...group.getTransformerProps()} />;
}

function parts(container: HTMLElement) {
  return {
    root: container.querySelector('.frameable-transformer') as HTMLElement,
    handles: [...container.querySelectorAll<HTMLElement>('.frameable-handle')],
    rotate: container.querySelector<HTMLElement>('.frameable-rotate'),
  };
}

const handleNames = (container: HTMLElement) =>
  parts(container).handles.map(handle => handle.dataset['frameableHandle']);

describe('Transformer', () => {
  it('passes attributes to its root and keeps its own handlers', () => {
    const onPointerDown = vi.fn();
    const onChange = vi.fn();
    const { container } = render(
      <Standalone
        onChange={onChange}
        id="photo"
        data-kind="image"
        aria-roledescription="marco móvil"
        onPointerDown={onPointerDown}
      />
    );
    const { root } = parts(container);
    expect(root.id).toBe('photo');
    expect(root.dataset['kind']).toBe('image');
    expect(root.getAttribute('aria-roledescription')).toBe('marco móvil');
    fireEvent.pointerDown(root, pointer(0, 0));
    fireEvent.pointerUp(root, pointer(20, 0));
    expect(onPointerDown).toHaveBeenCalledOnce();
    expect(onChange).toHaveBeenLastCalledWith({ ...start, x: 30 });
  });

  it('focuses its root from a handle when it is not draggable', () => {
    const { container } = render(<Standalone draggable={false} />);
    const { root, handles } = parts(container);
    fireEvent.pointerDown(handles[0] as HTMLElement, pointer(0, 0));
    expect(document.activeElement).toBe(root);
  });

  it('renders nothing for a null frame', () => {
    const { container } = render(<Standalone frame={null} />);
    expect(container.childElementCount).toBe(0);
  });

  it('renders eight resize handles, a rotate handle and drag props by default', () => {
    const { container } = render(<Standalone />);
    const { root, rotate } = parts(container);
    expect(handleNames(container).sort()).toEqual(['e', 'n', 'ne', 'nw', 's', 'se', 'sw', 'w']);
    expect(rotate).not.toBeNull();
    expect(root.dataset['frameable']).toBe('move');
  });

  it('renders only the requested handles', () => {
    const { container } = render(<Standalone handles={['e', 'w']} rotate={false} />);
    expect(handleNames(container)).toEqual(['e', 'w']);
    expect(parts(container).rotate).toBeNull();
  });

  it('lets pointers through the body when it is not draggable', () => {
    const onChange = vi.fn();
    const { container } = render(<Standalone draggable={false} onChange={onChange} />);
    const { root } = parts(container);
    fireEvent.pointerDown(root, pointer(0, 0));
    fireEvent.pointerUp(root, pointer(30, 0));
    expect(root.dataset['frameable']).toBeUndefined();
    expect(root.style.pointerEvents).toBe('none');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('resizes when a handle is dragged', () => {
    const onChange = vi.fn();
    const { container } = render(<Standalone handles={['e']} onChange={onChange} />);
    const handle = parts(container).handles[0] as HTMLElement;
    fireEvent.pointerDown(handle, pointer(110, 45));
    fireEvent.pointerUp(handle, pointer(140, 45));
    expect(onChange).toHaveBeenLastCalledWith({ ...start, width: 130 });
    expect(parts(container).root.style.width).toBe('130px');
  });

  it('marks its root while it changes', () => {
    const { container } = render(<Standalone />);
    const { root } = parts(container);
    expect(root.hasAttribute('data-frameable-active')).toBe(false);
    fireEvent.pointerDown(root, pointer(0, 0));
    fireEvent.pointerMove(root, pointer(20, 0));
    expect(root.getAttribute('data-frameable-active')).toBe('');
    fireEvent.pointerUp(root, pointer(20, 0));
    expect(root.hasAttribute('data-frameable-active')).toBe(false);
  });

  it('exposes the zoom as a custom property', () => {
    const { container } = render(<Standalone zoom={2.5} />);
    expect(parts(container).root.style.getPropertyValue('--frameable-zoom')).toBe('2.5');
  });

  const cursors = (container: HTMLElement) =>
    Object.fromEntries(
      parts(container).handles.map(handle => [
        handle.dataset['frameableHandle'],
        handle.style.getPropertyValue('--frameable-cursor'),
      ])
    );

  it.each([
    [0, { n: 'ns-resize', ne: 'nesw-resize', e: 'ew-resize', se: 'nwse-resize' }],
    [45, { n: 'nesw-resize', ne: 'ew-resize', e: 'nwse-resize', se: 'ns-resize' }],
    [90, { n: 'ew-resize', ne: 'nwse-resize', e: 'ns-resize', se: 'nesw-resize' }],
    [-45, { n: 'nwse-resize', ne: 'ns-resize', e: 'nesw-resize', se: 'ew-resize' }],
  ])('points the handle cursors along a frame rotated %s degrees', (rotation, expected) => {
    const { container } = render(<Standalone frame={{ ...start, rotation }} />);
    expect(cursors(container)).toMatchObject(expected);
  });

  it('leaves the cursor property itself to the stylesheet', () => {
    const { container } = render(<Standalone />);
    expect(parts(container).handles.map(handle => handle.style.cursor)).toEqual(
      HANDLES.map(() => '')
    );
  });

  it('reports guides while snapping and clears them on unmount', async () => {
    const onGuidesChange = vi.fn<(guides: Guide[]) => void>();
    const snap = snapToFrames([{ x: 200, y: 20, width: 50, height: 50, rotation: 0 }]);
    const { container, unmount } = render(
      <Standalone handles={['e']} snap={snap} onGuidesChange={onGuidesChange} />
    );
    const handle = parts(container).handles[0] as HTMLElement;
    fireEvent.pointerDown(handle, pointer(110, 45));
    fireEvent.pointerMove(handle, pointer(198, 45));
    await nextFrame();
    expect(onGuidesChange.mock.lastCall?.[0].length).toBeGreaterThan(0);
    unmount();
    expect(onGuidesChange).toHaveBeenLastCalledWith([]);
  });

  const cases: { operations: Operation[]; handles: number; rotate: boolean; move: boolean }[] = [
    { operations: ['move'], handles: 0, rotate: false, move: true },
    { operations: ['resize'], handles: 8, rotate: false, move: false },
    { operations: ['rotate'], handles: 0, rotate: true, move: false },
    { operations: [], handles: 0, rotate: false, move: false },
  ];

  describe.each([
    ['standalone', (constraints: Constraints) => <Standalone constraints={constraints} />],
    ['grouped', (constraints: Constraints) => <Grouped constraints={constraints} />],
  ])('%s', (_, element) => {
    it.each(cases)('offers only $operations', ({ operations, handles, rotate, move }) => {
      const { container } = render(element({ operations }));
      const rendered = parts(container);
      expect(rendered.handles).toHaveLength(handles);
      expect(rendered.rotate !== null).toBe(rotate);
      expect(rendered.root.dataset['frameable']).toBe(move ? 'move' : undefined);
      expect(rendered.root.style.pointerEvents).toBe(move ? '' : 'none');
    });
  });
});

describe('transformer.css', () => {
  const testUrl = import.meta.url;
  const css = readFileSync(new URL('../src/transformer.css', testUrl).pathname, 'utf8');

  function renderStyled(ancestor: object = {}, own: object = {}) {
    const { container } = render(
      <div style={ancestor}>
        <style>{css}</style>
        <Standalone style={own} />
      </div>
    );
    const { root, handles, rotate } = parts(container);
    const handle = getComputedStyle(handles[0] as HTMLElement);
    return {
      outline: getComputedStyle(root).outlineColor,
      handle: handle.borderTopColor,
      rotate: getComputedStyle(rotate as HTMLElement).borderTopColor,
      size: handle.width,
    };
  }

  const themed = (color: string, size: string) => ({
    outline: color,
    handle: color,
    rotate: color,
    size,
  });

  const red = { '--frameable-color': 'rgb(255, 0, 0)', '--frameable-handle-size': '20px' };
  const green = { '--frameable-color': 'rgb(0, 128, 0)', '--frameable-handle-size': '6px' };

  it('keeps the default color and handle size', () => {
    expect(renderStyled()).toEqual(themed('rgb(59, 130, 246)', '10px'));
  });

  it('inherits color and handle size from an ancestor', () => {
    expect(renderStyled(red)).toEqual(themed('rgb(255, 0, 0)', '20px'));
  });

  it('prefers values set on the transformer itself', () => {
    expect(renderStyled(red, green)).toEqual(themed('rgb(0, 128, 0)', '6px'));
  });

  it.each(HANDLES)('falls back to the unrotated cursor for %s', handle => {
    const rule = css.match(new RegExp(`\\.frameable-handle--${handle} \\{[^}]*\\}`))?.[0];
    expect(rule).toContain(`cursor: var(--frameable-cursor, ${handleCursor(handle, 0)});`);
  });

  it('colors the guides with a themeable default', () => {
    expect(css).toMatch(/\.frameable-guide \{\s*background: var\(--frameable-guide-color, #\w+\);/);
  });
});

it('renders an app once per frame when it keeps the guides in its state', async () => {
  const commits = vi.fn();
  function App() {
    const [frame, setFrame] = useState<Frame>({ x: 0, y: 0, width: 50, height: 50, rotation: 0 });
    const [guides, setGuides] = useState<Guide[]>([]);
    return (
      <Profiler id="app" onRender={commits}>
        <Transformer
          data-testid="once"
          data-guides={guides.length}
          frame={frame}
          onChange={setFrame}
          onGuidesChange={setGuides}
          snap={snapToFrames([{ x: 100, y: 0, width: 50, height: 50, rotation: 0 }])}
        />
      </Profiler>
    );
  }
  render(<App />);
  const element = screen.getByTestId('once');
  const at = (clientX: number) => ({ pointerId: 1, button: 0, clientX, clientY: 0 });
  fireEvent.pointerDown(element, at(0));
  fireEvent.pointerMove(element, at(20));
  await nextFrame();
  commits.mockClear();
  fireEvent.pointerMove(element, at(98));
  await nextFrame();
  expect(element.dataset.guides).not.toBe('0');
  expect(commits).toHaveBeenCalledOnce();
});

it('leaves what it contains usable while it is disabled', () => {
  const { container } = render(
    <Standalone disabled>
      <button>open</button>
    </Standalone>
  );
  const { root, handles } = parts(container);
  expect(root.style.pointerEvents).toBe('');
  expect(handles).toHaveLength(0);
});
