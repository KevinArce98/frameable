import type { Frame, Point, Viewport, ZoomLimits } from 'frameable-core';
import type { AutoPan } from './edgePan';
import type { Inertia } from './inertia';

export type WheelMode = 'pan' | 'zoom' | 'page' | false;

export type PanOnDrag = boolean | 'background';

export type PanState = 'idle' | 'ready' | 'panning';

export type AnimationOptions = { duration?: number | undefined };

export type ZoomToOptions = AnimationOptions & { point?: Point | undefined };

export type ViewportOptions = ZoomLimits & {
  viewport: Viewport;
  onChange: (viewport: Required<Viewport>) => void;
  autoPan?: AutoPan | undefined;
  bounds?: Frame | undefined;
  touch?: boolean | undefined;
  wheel?: WheelMode | undefined;
  panOnDrag?: PanOnDrag | undefined;
  shortcuts?: boolean | undefined;
  inertia?: Inertia | undefined;
  disabled?: boolean | undefined;
};
