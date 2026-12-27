import type { Viewport } from 'frameable-core';
import type { Batch } from './batch';
import { viewOf } from './dom';
import { createEdgePull, edgeZoneOf, everyFrame, registerEdgePanner } from './edgePan';
import type { PannedDrag } from './edgePan';
import { measureSurface } from './surface';
import type { Host } from './surface';
import { createKeyInput } from './viewportKeys';
import type { PanOnDrag, PanState, ViewportOptions } from './viewportOptions';
import { createPanInput } from './viewportPan';
import { createViewportStore } from './viewportStore';
import type { ViewportPart, ViewportStore } from './viewportStore';
import { createTouchInput } from './viewportTouch';
import { createWheelInput } from './viewportWheel';

export type ViewportInteractions = Pick<ViewportStore, 'zoomTo' | 'fit' | 'reveal'> & {
  connect: () => void;
  disconnect: () => void;
  cancel: () => void;
};

type Connection = { element: HTMLElement; letGo: () => void; close: () => void };

export function panStateFor(
  reported: PanState,
  { panOnDrag, disabled }: { panOnDrag?: PanOnDrag | undefined; disabled?: boolean | undefined }
): PanState {
  return reported === 'idle' && panOnDrag === true && !disabled ? 'ready' : reported;
}

function panAtEdges(
  { element, options, store }: ViewportPart,
  drag: PannedDrag,
  signal: AbortSignal,
  batch: Batch | undefined
): () => void {
  const pullOf = createEdgePull(element, drag);
  return everyFrame(
    viewOf(element),
    seconds => {
      const { autoPan, disabled } = options();
      const zone = edgeZoneOf(autoPan);
      if (!zone || disabled || signal.aborted) return;
      const pull = pullOf(zone.margin);
      const pixels = zone.speed * seconds;
      if (!pull.x && !pull.y) return;
      const measure = (viewport: Viewport) => measureSurface(element, viewport);
      const previous = measure(store.current());
      store.panBy({ x: pull.x * pixels, y: pull.y * pixels });
      drag.follow(measure(store.current()), previous);
    },
    batch
  );
}

function createInputs(part: ViewportPart, setPanState: (state: PanState) => void) {
  const { options } = part;
  const report = () => {
    const resting = pan.isReady() ? 'ready' : 'idle';
    setPanState(touch.isActive() || pan.isPanning() ? 'panning' : resting);
  };
  const pan = createPanInput({ ...part, onChange: report });
  const touch = createTouchInput({
    ...part,
    onChange: report,
    onStart: pan.release,
    onLift: ({ pointerId, client }) => {
      const { panOnDrag } = options();
      if (panOnDrag) pan.start({ pointerId, start: client, isExclusive: panOnDrag === true });
    },
  });
  return { pan, touch, wheel: createWheelInput(part), keys: createKeyInput(part) };
}

type Inputs = ReturnType<typeof createInputs>;

function listenOnElement(element: HTMLElement, { wheel, touch, pan }: Inputs, signal: AbortSignal) {
  const cancelable = { passive: false, signal };
  element.addEventListener('wheel', wheel.onWheel, cancelable);
  element.addEventListener('touchstart', touch.onTouchStart, cancelable);
  element.addEventListener('touchmove', pan.keepStillWhileGrabbed, cancelable);
  if (navigator.maxTouchPoints) return;
  element.addEventListener('gesturestart', wheel.onGesture, { signal });
  element.addEventListener('gesturechange', wheel.onGesture, { signal });
}

function listenOnWindow(view: Window, { touch, pan, keys }: Inputs, signal: AbortSignal) {
  const first = { capture: true, signal };
  const onPointerDown = (event: PointerEvent) => {
    touch.onPointerDown(event);
    if (!touch.isActive()) pan.onPointerDown(event);
  };
  const onPointerMove = (event: PointerEvent) => {
    touch.onPointerMove(event);
    pan.onPointerMove(event);
  };
  const onPointerEnd = (event: PointerEvent) => {
    touch.onPointerEnd(event);
    pan.onPointerEnd(event);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    keys.onKeyDown(event);
    pan.onKeyDown(event);
  };
  view.addEventListener('pointerdown', onPointerDown, first);
  view.addEventListener('mousedown', pan.onMouseDown, first);
  view.addEventListener('selectstart', pan.keepStillWhileGrabbed, first);
  view.addEventListener('dragstart', pan.keepStillWhileGrabbed, first);
  view.addEventListener('pointermove', onPointerMove, first);
  view.addEventListener('pointerup', onPointerEnd, first);
  view.addEventListener('pointercancel', onPointerEnd, first);
  view.addEventListener('keydown', onKeyDown, { signal });
  view.addEventListener('keyup', pan.onKeyUp, { signal });
}

export function createViewportController({
  options,
  surface,
  setState: setPanState,
  batch,
}: Host<ViewportOptions, PanState>): ViewportInteractions {
  let connection: Connection | null = null;

  const view = () => viewOf(connection?.element ?? surface().element());
  const store = createViewportStore({ options, surface, view, batch });
  const { zoomTo, fit, reveal } = store;

  const open = (element: HTMLElement): Connection => {
    const part: ViewportPart = { element, options, store };
    const inputs = createInputs(part, setPanState);
    const listeners = new AbortController();
    const { signal } = listeners;
    const letGo = () => {
      inputs.touch.letGo();
      inputs.pan.letGo();
    };
    listenOnElement(element, inputs, signal);
    listenOnWindow(viewOf(element), inputs, signal);
    viewOf(element).addEventListener('blur', letGo, { signal });
    const unregister = registerEdgePanner(element, drag => panAtEdges(part, drag, signal, batch));
    signal.addEventListener('abort', unregister);
    return { element, letGo, close: () => listeners.abort() };
  };

  const cancel = () => {
    store.cancel();
    connection?.letGo();
  };

  const disconnect = () => {
    if (!connection) return;
    cancel();
    connection.close();
    connection = null;
  };

  const connect = () => {
    const element = surface().element();
    if (element === (connection?.element ?? null)) return;
    disconnect();
    if (element) connection = open(element);
  };

  return { connect, disconnect, zoomTo, fit, reveal, cancel };
}
