import {
  alignFrames,
  center,
  clampZoom,
  containsPoint,
  distributeFrames,
  screenToSurface,
  visibleFrame,
} from 'frameable-core';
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
import { BOARD, Board } from './Board';
import { ArrangeButtons, NumberField, OrderButtons, Toggle } from './controls';
import type { Axis } from './controls';
import { Distort, ShapeFields } from './Distort';
import type { ShapeControls } from './Distort';
import { formatMeasurement, formatPoint, round } from './format';
import {
  ARTBOARD,
  EMPTY_FRAME,
  GUIDE_LINES,
  MIN_SIZE,
  NEW_SHAPE,
  addCopies,
  addShape,
  duplicated,
  initialItems,
  movedTo,
} from './items';
import type { Item } from './items';
import { Layer } from './Layer';
import type { LayerActivity } from './Layer';
import { KeyboardShortcuts, TransactionLog } from './panels';
import type { LogEntry } from './panels';
import { SCENARIOS, scenariosIn, searchFor } from './scenarios';
import type { ScenarioId } from './scenarios';
import { Topbar } from './Topbar';
import type { Tool } from './Topbar';
import { useShortcuts } from './useShortcuts';

const ZOOM_LIMITS = { minZoom: 0.25, maxZoom: 4 };
const HOME: Required<Viewport> = { zoom: 1, pan: { x: 0, y: 0 } };
const GRID = 24;
const FIT = { padding: 64, duration: 240 };
const PINCH_REACH = 48;
const TURN_THRESHOLD = 8;

export function App() {
  const [items, setItems] = useState(initialItems);
  const history = useHistory({ value: items, onChange: setItems });
  const [selected, setSelected] = useState<string[]>(['card']);
  const [viewport, setViewport] = useState(HOME);
  const [scenarios, setScenarios] = useState(() => scenariosIn(window.location.search));
  const [tool, setTool] = useState<Tool>('select');
  const [activities, setActivities] = useState<Record<string, LayerActivity>>({});
  const [livePinch, setLivePinch] = useState<Transaction | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [overlay, setOverlay] = useState<HTMLDivElement | null>(null);
  const surface = useRef<SurfaceHandle>(null);
  const shape = useRef<ShapeControls>(null);
  const toFocus = useRef<string | null>(null);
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
    panOnDrag: tool === 'hand',
    inertia: scenarios.inertia,
    surface,
  });
  const { announce, onTransaction: announceTransaction, getLiveRegionProps } = useAnnouncer();

  const { onTransaction: remember } = history;

  useEffect(() => {
    const id = toFocus.current;
    toFocus.current = null;
    if (id) document.querySelector<HTMLElement>(`[data-frameable-item="${id}"]`)?.focus();
  });

  useEffect(() => {
    const canvas = surface.current?.element();
    if (!canvas) return;
    const observer = new ResizeObserver(() => {
      if (canvas.clientWidth === 0) return;
      observer.disconnect();
      const isNarrow = canvas.clientWidth < ARTBOARD.x + ARTBOARD.width;
      if (scenariosIn(window.location.search).board) fit([ARTBOARD, BOARD], { padding: 48 });
      else if (isNarrow) fit(ARTBOARD, { padding: 24 });
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [fit]);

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
      flip: scenarios.flip,
      ...(scenarios.bounds ? { bounds: ARTBOARD } : {}),
    }),
    [scenarios.bounds, scenarios.flip]
  );
  const layerConstraints = useMemo<Constraints>(
    () => (scenarios.ratio ? { ...constraints, aspectRatio: 'preserve' } : constraints),
    [constraints, scenarios.ratio]
  );

  const framesExcept = useCallback(
    (excluded: readonly string[]) =>
      items.filter(item => !excluded.includes(item.id)).map(item => item.frame),
    [items]
  );
  const apartFrom = (excluded: readonly string[]): Constraints =>
    scenarios.apart ? { obstacles: framesExcept(excluded) } : {};

  const snapFor = useCallback(
    (excluded: readonly string[]): Snapper[] => {
      const others = framesExcept(excluded);
      return [
        ...(scenarios.grid ? [snapToGrid(GRID)] : []),
        ...(scenarios.lines ? [snapToLines(GUIDE_LINES)] : []),
        ...(scenarios.layers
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
    [scenarios.grid, scenarios.lines, scenarios.layers, framesExcept]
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
    memberConstraints: { minWidth: MIN_SIZE, minHeight: MIN_SIZE },
    snap: groupSnap,
    inertia: scenarios.inertia,
    surface,
    label: 'Selection',
  });

  const editItems = (next: Item[], added: readonly Item[], message: string) => {
    history.record();
    setItems(next);
    setSelected(added.map(({ id }) => id));
    toFocus.current = added.length === 1 ? (added[0]?.id ?? null) : null;
    announce(message);
  };

  const insert = (frame: Frame) => {
    const next = addShape(items, frame);
    editItems(next, next.slice(-1), 'Shape added');
    setTool('select');
  };

  const insertInView = () => {
    const element = surface.current?.element();
    if (!element) return;
    const { clientWidth: width, clientHeight: height } = element;
    const { x, y } = center(visibleFrame(viewport, { width, height }));
    const corner = { x: x - NEW_SHAPE.width / 2, y: y - NEW_SHAPE.height / 2 };
    insert({ ...corner, ...NEW_SHAPE, rotation: 0 });
  };

  const duplicateSelection = () => {
    const copies = duplicated(items, selected);
    if (copies.length > 0) editItems([...items, ...copies], copies, 'Selection duplicated');
  };

  const deleteSelection = () => {
    if (selected.length === 0) return;
    const rest = items.filter(({ id }) => !selected.includes(id));
    editItems(rest, [], 'Selection deleted');
    surface.current?.element()?.focus({ preventScroll: true });
  };

  const moveSelection = (end: 'front' | 'back') => {
    history.record();
    setItems(movedTo(end, items, selected));
    announce(end === 'front' ? 'Brought to the front' : 'Sent to the back');
  };

  const draw = useDraw({
    constraints: { ...constraints, ...apartFrom([]) },
    defaultSize: NEW_SHAPE,
    sizeThreshold: 8,
    disabled: tool !== 'draw',
    snap: snapFor([]),
    surface,
    onDraw: insert,
  });

  const layerPinchOptions = {
    frame: current?.frame ?? EMPTY_FRAME,
    disabled: !current,
    onChange: updateCurrent,
    onTransaction,
    constraints: { ...layerConstraints, ...apartFrom(selected) },
  };
  const pinched = multiple ? group.frame : current?.frame;
  const { guides: pinchGuides, getPinchProps } = usePinch({
    ...(multiple ? group.getPinchOptions() : layerPinchOptions),
    snap: groupSnap,
    surface,
    rotationThreshold: TURN_THRESHOLD,
    canStart: fingers =>
      Boolean(pinched) &&
      fingers.some(finger =>
        containsPoint(pinched ?? EMPTY_FRAME, finger, { margin: PINCH_REACH / zoom })
      ),
    ...(tool === 'draw' ? { disabled: true } : {}),
  });

  const guides = [
    ...items.flatMap(item => activities[item.id]?.guides ?? []),
    ...group.guides,
    ...draw.guides,
    ...pinchGuides,
  ];
  const matched = new Set(guides.flatMap(({ frames = [] }) => frames));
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

  const toggleScenario = (id: ScenarioId, isOn: boolean) => {
    const next = { ...scenarios, [id]: isOn };
    setScenarios(next);
    window.history.replaceState(null, '', searchFor(next));
    if (id === 'board' && isOn) fit([ARTBOARD, BOARD], { padding: 48 });
  };

  const arrange = (rearrange: Rearrange, message: string) => {
    group.arrange(rearrange);
    announce(message);
  };
  const align = (alignment: Alignment) =>
    arrange(frames => alignFrames(frames, alignment), 'Layers aligned');
  const distribute = (axis: Axis) =>
    arrange(frames => distributeFrames(frames, axis), 'Layers distributed');

  useShortcuts({
    undo: history.undo,
    redo: history.redo,
    duplicate: duplicateSelection,
    remove: deleteSelection,
    pickTool: setTool,
  });

  return (
    <div className="app">
      <Topbar
        tool={tool}
        onTool={setTool}
        onInsertShape={insertInView}
        zoom={zoom}
        onStepZoom={stepZoom}
        onFit={zoomToFit}
        onResetZoom={() => {
          stopZoom();
          setViewport(HOME);
          announce('Zoom 100%');
        }}
        history={history}
        announce={announce}
      />

      <aside className="sidebar">
        <section className="section">
          <h2 className="section__title">Scenario</h2>
          {SCENARIOS.map(({ id, label, hint }) => (
            <Toggle
              key={id}
              label={label}
              hint={hint}
              checked={scenarios[id]}
              onChange={isOn => toggleScenario(id, isOn)}
            />
          ))}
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
          {selectedItems.length > 0 && <OrderButtons onMove={moveSelection} />}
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
              {scenarios.shape && (
                <ShapeFields
                  item={current}
                  onEdit={editCurrent}
                  onReset={() => shape.current?.reset()}
                />
              )}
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
              Pinch the selection to move, resize and rotate it. Pinch the canvas to zoom.
            </p>
          )}
        </section>

        <TransactionLog transactions={log} />
        <KeyboardShortcuts />
      </aside>

      <main
        className="stage"
        style={scenarios.zoom ? { zoom: 0.6 } : undefined}
        data-dragging={dragging}
        data-drawing={tool === 'draw'}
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
            {scenarios.lines &&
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
                matched={matched.has(item.frame)}
                showHandles={!scenarios.shape && current?.id === item.id}
                overlay={overlay}
                zoom={zoom}
                itemProps={sel.getItemProps(item)}
                group={multiple && selected.includes(item.id) ? group : null}
                pinch={current?.id === item.id ? livePinch : null}
                constraints={{ ...layerConstraints, ...apartFrom([item.id]) }}
                snap={snapFor([item.id])}
                inertia={scenarios.inertia}
                onChange={onChange}
                onTransaction={onTransaction}
                onDuplicate={duplicate}
                onActivity={onActivity}
              />
            ))}
            {scenarios.shape && current && (
              <Distort
                key={current.id}
                item={current}
                controls={shape}
                zoom={zoom}
                constraints={constraints}
                onChange={onChange}
                onWarp={onWarp}
                onTransaction={onTransaction}
                onWarpTransaction={onWarpTransaction}
              />
            )}
            {scenarios.board && <Board zoom={zoom} announce={announce} onTransaction={record} />}
            <div ref={setOverlay} />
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
            <span className="statusbar__pointer">
              pointer <strong>{pointer ? formatPoint(pointer) : '—'}</strong>
            </span>
          )}
          <span>
            zoom <strong>{Math.round(zoom * 100)}%</strong>
          </span>
          <span>
            pan <strong>{formatPoint(pan)}</strong>
          </span>
          {scenarios.zoom && (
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
