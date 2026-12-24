import { alignFrames, clampZoom, distributeFrames, screenToSurface } from 'frameable-core';
import type {
  Alignment,
  Constraints,
  Frame,
  Snapper,
  Transaction,
  Viewport,
  Warp,
} from 'frameable-core';
import {
  Guides,
  Surface,
  Transformer,
  snapToBounds,
  snapToFrames,
  snapToGrid,
  snapToSpacing,
  toStyle,
  useAnnouncer,
  useGroup,
  usePinch,
  useSelection,
  useViewport,
} from 'frameable';
import type { GroupUpdate, SurfaceHandle } from 'frameable';
import { useCallback, useMemo, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent } from 'react';
import { version } from '../../../packages/react/package.json';
import { BOARD, Board } from './Board';
import { ArrangeButtons, NumberField, Toggle } from './controls';
import type { Axis } from './controls';
import { Distort, ShapeFields } from './Distort';
import { formatMeasurement, formatPoint, round } from './format';
import { CheckIcon, CopyIcon, FitIcon, GithubIcon, MinusIcon, PlusIcon, ResetIcon } from './icons';
import { ARTBOARD, EMPTY_FRAME, MIN_SIZE, initialItems } from './items';
import { Layer } from './Layer';
import type { LayerActivity } from './Layer';
import { KeyboardShortcuts, TransactionLog } from './panels';
import type { LogEntry } from './panels';

const ZOOM_LIMITS = { minZoom: 0.25, maxZoom: 4 };
const HOME: Required<Viewport> = { zoom: 1, pan: { x: 0, y: 0 } };
const GRID = 24;

export function App() {
  const [items, setItems] = useState(initialItems);
  const [selected, setSelected] = useState<string[]>(['card']);
  const [viewport, setViewport] = useState(HOME);
  const [cssZoom, setCssZoom] = useState(false);
  const [grid, setGrid] = useState(false);
  const [snapLayers, setSnapLayers] = useState(false);
  const [keepInside, setKeepInside] = useState(false);
  const [lockAspect, setLockAspect] = useState(false);
  const [inertia, setInertia] = useState(false);
  const [distort, setDistort] = useState(false);
  const [board, setBoard] = useState(false);
  const [activities, setActivities] = useState<Record<string, LayerActivity>>({});
  const [livePinch, setLivePinch] = useState<Transaction | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  const [copied, setCopied] = useState(false);
  const [dragging, setDragging] = useState(false);
  const surface = useRef<SurfaceHandle>(null);
  const { zoom, pan } = viewport;
  const { panState, zoomTo, fit } = useViewport({
    ...ZOOM_LIMITS,
    viewport,
    onChange: setViewport,
    surface,
  });
  const { announce, onTransaction: announceTransaction, getLiveRegionProps } = useAnnouncer();

  const record = useCallback((entry: LogEntry) => {
    if (entry.phase === 'update') return;
    setDragging(entry.phase === 'start' && entry.source === 'pointer');
    setLog(lines => [entry, ...lines].slice(0, 6));
  }, []);

  const onTransaction = useCallback(
    (t: Transaction) => {
      announceTransaction(t);
      if (t.kind === 'pinch') setLivePinch(t.phase === 'start' || t.phase === 'update' ? t : null);
      record(t);
    },
    [announceTransaction, record]
  );

  const onChange = useCallback((id: string, frame: Frame) => {
    setItems(list => list.map(item => (item.id === id ? { ...item, frame } : item)));
  }, []);

  const onWarp = useCallback((id: string, warp: Warp) => {
    setItems(list => list.map(item => (item.id === id ? { ...item, warp } : item)));
  }, []);

  const applyUpdates = useCallback((updates: GroupUpdate[]) => {
    const frames = new Map(updates.map(update => [update.id, update.frame]));
    setItems(list =>
      list.map(item => {
        const frame = frames.get(item.id);
        return frame ? { ...item, frame } : item;
      })
    );
  }, []);

  const onActivity = useCallback((id: string, activity: LayerActivity) => {
    setActivities(map => ({ ...map, [id]: activity }));
  }, []);

  const constraints = useMemo<Constraints>(
    () => ({
      minWidth: MIN_SIZE,
      minHeight: MIN_SIZE,
      ...(keepInside ? { bounds: ARTBOARD } : {}),
    }),
    [keepInside]
  );
  const layerConstraints = useMemo<Constraints>(
    () => (lockAspect ? { ...constraints, aspectRatio: 'preserve' } : constraints),
    [constraints, lockAspect]
  );

  const snapFor = useCallback(
    (excluded: readonly string[]): Snapper[] => {
      const others = items.filter(item => !excluded.includes(item.id)).map(item => item.frame);
      return [
        ...(grid ? [snapToGrid(GRID)] : []),
        ...(snapLayers
          ? [snapToFrames(others), snapToSpacing(others), snapToBounds(ARTBOARD)]
          : []),
      ];
    },
    [grid, snapLayers, items]
  );

  const sel = useSelection({
    items,
    selected,
    onChange: setSelected,
    getFrame: item => item.frame,
    surface,
  });

  const selectedItems = useMemo(
    () => items.filter(item => selected.includes(item.id)),
    [items, selected]
  );
  const multiple = selectedItems.length > 1;
  const current = selectedItems.length === 1 ? selectedItems[0] : undefined;
  const groupSnap = useMemo(() => snapFor(selected), [snapFor, selected]);

  const updateCurrent = (patch: Partial<Frame>) => {
    if (current) onChange(current.id, { ...current.frame, ...patch });
  };

  const group = useGroup({
    items: multiple ? selectedItems : [],
    getFrame: item => item.frame,
    onChange: applyUpdates,
    onTransaction,
    constraints,
    snap: groupSnap,
    inertia,
    surface,
    label: 'Selection',
  });

  const guides = [...items.flatMap(item => activities[item.id]?.guides ?? []), ...group.guides];

  const liveController = current ? activities[current.id] : group;
  const layerPinchOptions = {
    frame: current?.frame ?? EMPTY_FRAME,
    disabled: !current,
    onChange: updateCurrent,
    onTransaction,
    constraints,
  };
  const pinch = usePinch({
    ...(multiple ? group.getPinchOptions() : layerPinchOptions),
    controller: liveController ? [sel, liveController] : [sel],
    surface,
  });

  const surfaceProps = sel.getSurfaceProps(pinch.getPinchProps());

  const trackPointer = (event: PointerEvent<HTMLDivElement>) => {
    const matrix = surface.current?.getMatrix();
    if (!matrix) return;
    setPointer(screenToSurface({ x: event.clientX, y: event.clientY }, matrix));
  };

  const stepZoom = (direction: 1 | -1) => {
    const next = clampZoom(round(zoom + direction * 0.25, 2), ZOOM_LIMITS);
    zoomTo(next);
    announce(`Zoom ${Math.round(next * 100)}%`);
  };
  const zoomToFit = () => {
    const targets = selectedItems.length > 0 ? selectedItems : items;
    fit(
      targets.map(item => item.frame),
      { padding: 64 }
    );
    announce(selectedItems.length > 0 ? 'Zoomed to the selection' : 'Zoomed to every layer');
  };

  const toggleBoard = (next: boolean) => {
    setBoard(next);
    if (next) fit([ARTBOARD, BOARD], { padding: 48 });
    else setViewport(HOME);
  };

  const arrange = (rearrange: (frames: Frame[]) => Frame[], message: string) => {
    const frames = rearrange(selectedItems.map(item => item.frame));
    applyUpdates(
      selectedItems.map((item, index) => ({ id: item.id, frame: frames[index] ?? item.frame }))
    );
    announce(message);
  };
  const align = (alignment: Alignment) =>
    arrange(frames => alignFrames(frames, alignment), 'Layers aligned');
  const distribute = (axis: Axis) =>
    arrange(frames => distributeFrames(frames, axis), 'Layers distributed');

  const copyInstall = async () => {
    try {
      await navigator.clipboard.writeText('npm i frameable');
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <img className="brand__mark" src={`${import.meta.env.BASE_URL}logo.svg`} alt="" />
          <span className="brand__name">frameable</span>
          <span className="pill">v{version}</span>
          <span className="brand__tagline">You own the geometry. Frameable owns the math.</span>
        </div>
        <div className="topbar__actions">
          <div className="zoom" role="group" aria-label="Viewport zoom">
            <button
              type="button"
              className="btn btn--icon"
              onClick={() => stepZoom(-1)}
              aria-label="Zoom out"
            >
              <MinusIcon />
            </button>
            <span className="zoom__value">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              className="btn btn--icon"
              onClick={() => stepZoom(1)}
              aria-label="Zoom in"
            >
              <PlusIcon />
            </button>
            <button
              type="button"
              className="btn btn--icon"
              onClick={zoomToFit}
              aria-label="Zoom to fit"
              title="Zoom to the selection, or to every layer"
            >
              <FitIcon />
            </button>
            <button
              type="button"
              className="btn btn--icon"
              onClick={() => {
                setViewport(HOME);
                announce('Zoom 100%');
              }}
              aria-label="Reset zoom and pan"
            >
              <ResetIcon />
            </button>
          </div>
          <a
            className="btn btn--icon"
            href="https://github.com/KevinArce98/frameable"
            aria-label="Source on GitHub"
          >
            <GithubIcon />
          </a>
          <button type="button" className="btn btn--primary topbar__cta" onClick={copyInstall}>
            {copied ? <CheckIcon /> : <CopyIcon />}
            <code>npm i frameable</code>
          </button>
        </div>
      </header>

      <aside className="sidebar">
        <section className="section">
          <h2 className="section__title">Scenario</h2>
          <Toggle
            label="CSS zoom on the parent"
            hint="Applies zoom: 0.6 to the whole stage"
            checked={cssZoom}
            onChange={setCssZoom}
          />
          <Toggle
            label="Snap to grid"
            hint="24 unit grid, position and size"
            checked={grid}
            onChange={setGrid}
          />
          <Toggle
            label="Snap to layers"
            hint="Edges, centers, gaps and artboard"
            checked={snapLayers}
            onChange={setSnapLayers}
          />
          <Toggle
            label="Keep inside the artboard"
            hint="Bounds for the layers and the selection"
            checked={keepInside}
            onChange={setKeepInside}
          />
          <Toggle
            label="Lock aspect ratio"
            hint="Same as holding shift while resizing"
            checked={lockAspect}
            onChange={setLockAspect}
          />
          <Toggle
            label="Inertia"
            hint="A thrown layer slows down and stops"
            checked={inertia}
            onChange={setInertia}
          />
          <Toggle
            label="Skew and warp"
            hint="Slant from the sides, pull the corners"
            checked={distort}
            onChange={setDistort}
          />
          <Toggle
            label="Sortable board"
            hint="Lists next to the artboard"
            checked={board}
            onChange={toggleBoard}
          />
        </section>

        <section className="section">
          <h2 className="section__title">
            Frame
            {current && <span className="pill">{current.name}</span>}
            {multiple && <span className="pill">{selectedItems.length} layers</span>}
          </h2>
          {multiple && (
            <ArrangeButtons
              count={selectedItems.length}
              onAlign={align}
              onDistribute={distribute}
            />
          )}
          {current ? (
            <div className="fields" key={current.id}>
              <NumberField
                label="X"
                name="x"
                value={current.frame.x}
                onChange={x => updateCurrent({ x })}
              />
              <NumberField
                label="Y"
                name="y"
                value={current.frame.y}
                onChange={y => updateCurrent({ y })}
              />
              <NumberField
                label="W"
                name="width"
                value={current.frame.width}
                min={MIN_SIZE}
                onChange={width => updateCurrent({ width })}
              />
              <NumberField
                label="H"
                name="height"
                value={current.frame.height}
                min={MIN_SIZE}
                onChange={height => updateCurrent({ height })}
              />
              <NumberField
                label="R°"
                name="rotation"
                value={current.frame.rotation}
                onChange={rotation => updateCurrent({ rotation })}
                wide
              />
              {distort && <ShapeFields item={current} onChange={onChange} onWarp={onWarp} />}
            </div>
          ) : (
            <p className="empty">
              {multiple
                ? 'Drag any of them to move them all. The outline resizes and rotates them together.'
                : 'Select a layer to edit its frame. Drag on the canvas to marquee select, shift to add, alt to subtract.'}
            </p>
          )}
          {selectedItems.length > 0 && (
            <p className="empty touch-hint">
              Pinch with two fingers to move, resize and rotate the selection.
            </p>
          )}
        </section>

        <TransactionLog transactions={log} />
        <KeyboardShortcuts />
      </aside>

      <main
        className="stage"
        style={cssZoom ? { zoom: 0.6 } : undefined}
        data-dragging={dragging}
        data-pan={panState}
      >
        <Surface
          ref={surface}
          className="canvas"
          viewport={viewport}
          {...surfaceProps}
          style={
            {
              ...surfaceProps.style,
              position: 'absolute',
              backgroundSize: `${GRID * zoom}px ${GRID * zoom}px`,
              backgroundPosition: `${pan.x + (GRID * zoom) / 2}px ${pan.y + (GRID * zoom) / 2}px`,
              '--zoom': zoom,
            } as CSSProperties
          }
          onPointerMove={event => {
            surfaceProps.onPointerMove(event);
            trackPointer(event);
          }}
          onPointerLeave={() => setPointer(null)}
        >
          <div
            className="viewport"
            style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
          >
            <div className="artboard" style={toStyle(ARTBOARD)}>
              <span className="artboard__label">
                Artboard {ARTBOARD.width} × {ARTBOARD.height}
              </span>
            </div>
            {items.map(item => (
              <Layer
                key={item.id}
                item={item}
                selected={selected.includes(item.id)}
                showHandles={!distort && selected.length === 1 && selected[0] === item.id}
                itemProps={sel.getItemProps(item.id)}
                group={multiple && selected.includes(item.id) ? group : null}
                pinch={current?.id === item.id ? livePinch : null}
                constraints={layerConstraints}
                snap={snapFor([item.id])}
                inertia={inertia}
                onChange={onChange}
                onTransaction={onTransaction}
                onActivity={onActivity}
              />
            ))}
            {distort && current && (
              <Distort
                key={current.id}
                item={current}
                zoom={zoom}
                constraints={constraints}
                onChange={onChange}
                onWarp={onWarp}
                onTransaction={onTransaction}
                onWarpTransaction={record}
              />
            )}
            {board && <Board zoom={zoom} announce={announce} onTransaction={record} />}
            {multiple && (
              <Transformer {...group.getTransformerProps()} draggable={false} zoom={zoom} />
            )}
            {sel.marquee && <div className="marquee" style={toStyle(sel.marquee)} />}
            <Guides guides={guides} zoom={zoom} />
          </div>
        </Surface>
        <footer className="statusbar">
          {livePinch ? (
            <span>
              pinch <strong>{formatMeasurement(livePinch)}</strong>
            </span>
          ) : (
            <span>
              pointer <strong>{pointer ? formatPoint(pointer) : '—'}</strong>
            </span>
          )}
          <span>
            zoom <strong>{Math.round(zoom * 100)}%</strong>
          </span>
          <span>
            pan <strong>{formatPoint(pan)}</strong>
          </span>
          {cssZoom && (
            <span>
              css zoom <strong>0.6</strong>
            </span>
          )}
          <span className="statusbar__hint">
            Scroll or <kbd>space</kbd> + drag to pan · <kbd>ctrl</kbd> + scroll to zoom
          </span>
        </footer>
      </main>
      <div {...getLiveRegionProps()} />
    </div>
  );
}
