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
  describeWarp,
  snapToBounds,
  snapToFrames,
  snapToGrid,
  snapToLines,
  snapToRotation,
  snapToSizes,
  snapToSpacing,
  toStyle,
  useAnnouncer,
  useDraw,
  useGroup,
  useHistory,
  usePinch,
  useSelection,
  useViewport,
} from 'frameable';
import type { GroupUpdate, Rearrange, SurfaceHandle, WarpTransaction } from 'frameable';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent } from 'react';
import { version } from '../../../packages/react/package.json';
import { BOARD, Board } from './Board';
import { ArrangeButtons, NumberField, Toggle } from './controls';
import type { Axis } from './controls';
import { Distort, ShapeFields } from './Distort';
import { formatMeasurement, formatPoint, round } from './format';
import {
  CheckIcon,
  CopyIcon,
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
import {
  ARTBOARD,
  EMPTY_FRAME,
  GUIDE_LINES,
  MIN_SIZE,
  addCopies,
  addShape,
  initialItems,
} from './items';
import { Layer } from './Layer';
import type { LayerActivity } from './Layer';
import { KeyboardShortcuts, TransactionLog } from './panels';
import type { LogEntry } from './panels';

const ZOOM_LIMITS = { minZoom: 0.25, maxZoom: 4 };
const HOME: Required<Viewport> = { zoom: 1, pan: { x: 0, y: 0 } };
const GRID = 24;
const FIT = { padding: 64, duration: 240 };

export function App() {
  const [items, setItems] = useState(initialItems);
  const history = useHistory({ value: items, onChange: setItems });
  const [selected, setSelected] = useState<string[]>(['card']);
  const [viewport, setViewport] = useState(HOME);
  const [cssZoom, setCssZoom] = useState(false);
  const [grid, setGrid] = useState(false);
  const [snapLayers, setSnapLayers] = useState(false);
  const [guideLines, setGuideLines] = useState(false);
  const [keepInside, setKeepInside] = useState(false);
  const [keepApart, setKeepApart] = useState(false);
  const [hand, setHand] = useState(false);
  const [lockAspect, setLockAspect] = useState(false);
  const [flip, setFlip] = useState(false);
  const [drawing, setDrawing] = useState(false);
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
  const {
    panState,
    zoomTo,
    fit,
    reveal,
    cancel: stopZoom,
  } = useViewport({
    ...ZOOM_LIMITS,
    viewport,
    onChange: setViewport,
    panOnDrag: hand,
    surface,
  });
  const { announce, onTransaction: announceTransaction, getLiveRegionProps } = useAnnouncer();

  const { undo, redo, canUndo, canRedo, onTransaction: remember } = history;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const isTyping = event.target instanceof HTMLInputElement;
      if (isTyping || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z') return;
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undo, redo]);

  const record = useCallback((entry: LogEntry) => {
    if (entry.phase === 'update') return;
    setDragging(entry.phase === 'start' && entry.source === 'pointer');
    setLog(lines => [entry, ...lines].slice(0, 6));
  }, []);

  const onTransaction = useCallback(
    (t: Transaction) => {
      announceTransaction(t);
      if (t.kind === 'pinch') setLivePinch(t.phase === 'start' || t.phase === 'update' ? t : null);
      if (t.source === 'keyboard') reveal(t.frame, { padding: 24 });
      remember(t);
      record(t);
    },
    [announceTransaction, remember, record, reveal]
  );

  const onWarpTransaction = useCallback(
    (t: WarpTransaction) => {
      const message = describeWarp(t);
      if (message) announce(message);
      remember(t);
      record(t);
    },
    [announce, remember, record]
  );

  const onChange = useCallback((id: string, frame: Frame) => {
    setItems(list => list.map(item => (item.id === id ? { ...item, frame } : item)));
  }, []);

  const duplicate = useCallback((copies: { id: string; initial: Frame }[]) => {
    setItems(list => addCopies(list, copies));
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
      ...(flip ? { flip } : {}),
      ...(keepInside ? { bounds: ARTBOARD } : {}),
    }),
    [keepInside, flip]
  );
  const layerConstraints = useMemo<Constraints>(
    () => (lockAspect ? { ...constraints, aspectRatio: 'preserve' } : constraints),
    [constraints, lockAspect]
  );

  const framesExcept = useCallback(
    (excluded: readonly string[]) =>
      items.filter(item => !excluded.includes(item.id)).map(item => item.frame),
    [items]
  );
  const apartFrom = (excluded: readonly string[]): Constraints =>
    keepApart ? { obstacles: framesExcept(excluded) } : {};

  const snapFor = useCallback(
    (excluded: readonly string[]): Snapper[] => {
      const others = framesExcept(excluded);
      return [
        ...(grid ? [snapToGrid(GRID)] : []),
        ...(guideLines ? [snapToLines(GUIDE_LINES)] : []),
        ...(snapLayers
          ? [
              snapToSizes(others),
              snapToFrames(others),
              snapToSpacing(others),
              snapToBounds(ARTBOARD),
              snapToRotation(others),
            ]
          : []),
      ];
    },
    [grid, guideLines, snapLayers, framesExcept]
  );

  const sel = useSelection({
    items,
    selected,
    onChange: ids => {
      setSelected(ids);
      announce(ids.length === 0 ? 'Selection cleared' : `${ids.length} selected`);
    },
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

  const updateCurrent = (frame: Frame) => {
    if (current) onChange(current.id, frame);
  };
  const editCurrent = (changes: Partial<Frame>) => {
    if (current) activities[current.id]?.transform(changes, { constrain: true });
  };

  const group = useGroup({
    items: multiple ? selectedItems : [],
    getFrame: item => item.frame,
    onChange: applyUpdates,
    onTransaction,
    onDuplicate: ({ members }) => duplicate(members),
    constraints: { ...constraints, ...apartFrom(selected) },
    snap: groupSnap,
    inertia,
    surface,
    label: 'Selection',
  });

  const draw = useDraw({
    constraints: { ...constraints, ...apartFrom([]) },
    disabled: !drawing,
    snap: snapFor([]),
    surface,
    onDraw: frame => {
      const next = addShape(items, frame);
      history.record();
      setItems(next);
      setSelected(next.slice(-1).map(({ id }) => id));
      setDrawing(false);
      announce('Shape added');
    },
  });

  const layerPinchOptions = {
    frame: current?.frame ?? EMPTY_FRAME,
    disabled: !current,
    onChange: updateCurrent,
    onTransaction,
    constraints: { ...constraints, ...apartFrom(selected) },
  };
  const { guides: pinchGuides, getPinchProps } = usePinch({
    ...(multiple ? group.getPinchOptions() : layerPinchOptions),
    snap: groupSnap,
    surface,
    ...(drawing ? { disabled: true } : {}),
  });

  const guides = [
    ...items.flatMap(item => activities[item.id]?.guides ?? []),
    ...group.guides,
    ...draw.guides,
    ...pinchGuides,
  ];
  const copying = [group.transaction, ...items.map(({ id }) => activities[id]?.transaction)].find(
    transaction => transaction?.duplicate
  );

  const surfaceProps = sel.getSurfaceProps(draw.getDrawProps(getPinchProps()));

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
      FIT
    );
    announce(selectedItems.length > 0 ? 'Zoomed to the selection' : 'Zoomed to every layer');
  };

  const toggleBoard = (next: boolean) => {
    setBoard(next);
    if (next) return fit([ARTBOARD, BOARD], { padding: 48 });
    stopZoom();
    setViewport(HOME);
  };

  const arrange = (rearrange: Rearrange, message: string) => {
    group.arrange(rearrange);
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
          <button
            type="button"
            className="btn btn--icon"
            aria-label="Draw a shape"
            aria-pressed={drawing}
            title="Draw a shape by dragging on the canvas"
            onClick={() => {
              setDrawing(!drawing);
              setHand(false);
            }}
          >
            <DrawIcon />
          </button>
          <button
            type="button"
            className="btn btn--icon"
            aria-label="Hand tool"
            aria-pressed={hand}
            title="Drag to move the canvas"
            onClick={() => {
              setHand(!hand);
              setDrawing(false);
            }}
          >
            <HandIcon />
          </button>
          <div className="zoom" role="group" aria-label="History">
            <button
              type="button"
              className="btn btn--icon"
              onClick={undo}
              disabled={!canUndo}
              aria-label="Undo"
            >
              <UndoIcon />
            </button>
            <button
              type="button"
              className="btn btn--icon"
              onClick={redo}
              disabled={!canRedo}
              aria-label="Redo"
            >
              <RedoIcon />
            </button>
          </div>
          <div className="zoom" role="group" aria-label="Viewport zoom">
            <button
              type="button"
              className="btn btn--icon zoom__step"
              onClick={() => stepZoom(-1)}
              aria-label="Zoom out"
            >
              <MinusIcon />
            </button>
            <span className="zoom__value">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              className="btn btn--icon zoom__step"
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
              className="btn btn--icon zoom__reset"
              onClick={() => {
                stopZoom();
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
            hint="Edges, centers, gaps, sizes, angles"
            checked={snapLayers}
            onChange={setSnapLayers}
          />
          <Toggle
            label="Snap to guide lines"
            hint="Two lines placed by the user"
            checked={guideLines}
            onChange={setGuideLines}
          />
          <Toggle
            label="Keep inside the artboard"
            hint="Bounds for the layers and the selection"
            checked={keepInside}
            onChange={setKeepInside}
          />
          <Toggle
            label="Keep layers apart"
            hint="A layer stops at the others"
            checked={keepApart}
            onChange={setKeepApart}
          />
          <Toggle
            label="Lock aspect ratio"
            hint="Same as holding shift while resizing"
            checked={lockAspect}
            onChange={setLockAspect}
          />
          <Toggle
            label="Flip past the opposite edge"
            hint="Mirrors the content of the layer"
            checked={flip}
            onChange={setFlip}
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
                onChange={x => editCurrent({ x })}
              />
              <NumberField
                label="Y"
                name="y"
                value={current.frame.y}
                onChange={y => editCurrent({ y })}
              />
              <NumberField
                label="W"
                name="width"
                value={current.frame.width}
                min={MIN_SIZE}
                onChange={width => editCurrent({ width })}
              />
              <NumberField
                label="H"
                name="height"
                value={current.frame.height}
                min={MIN_SIZE}
                onChange={height => editCurrent({ height })}
              />
              <NumberField
                label="R°"
                name="rotation"
                value={current.frame.rotation}
                onChange={rotation => editCurrent({ rotation })}
                wide
              />
              {distort && <ShapeFields item={current} onEdit={editCurrent} onWarp={onWarp} />}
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
        data-drawing={drawing}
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
            {guideLines &&
              GUIDE_LINES.map(({ axis, position }) => (
                <div
                  key={axis}
                  className={`ruler ruler--${axis}`}
                  style={axis === 'x' ? { left: position } : { top: position }}
                />
              ))}
            {copying && <div className="ghost" style={toStyle(copying.initial)} />}
            {items.map(item => (
              <Layer
                key={item.id}
                item={item}
                selected={selected.includes(item.id)}
                showHandles={!distort && selected.length === 1 && selected[0] === item.id}
                itemProps={sel.getItemProps(item)}
                group={multiple && selected.includes(item.id) ? group : null}
                pinch={current?.id === item.id ? livePinch : null}
                constraints={{ ...layerConstraints, ...apartFrom([item.id]) }}
                snap={snapFor([item.id])}
                inertia={inertia}
                onChange={onChange}
                onTransaction={onTransaction}
                onDuplicate={duplicate}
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
                onWarpTransaction={onWarpTransaction}
              />
            )}
            {board && <Board zoom={zoom} announce={announce} onTransaction={record} />}
            {multiple && (
              <Transformer {...group.getTransformerProps()} draggable={false} zoom={zoom} />
            )}
            {sel.marquee && <div className="marquee" style={toStyle(sel.marquee)} />}
            {draw.frame && <div className="marquee" style={toStyle(draw.frame)} />}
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
