import { effectScope, shallowRef } from 'vue';
import { expect, it, vi } from 'vitest';
import type {
  DrawOptions,
  FrameOptions,
  HistoryOptions,
  PinchOptions,
  SelectionOptions,
  SortableOptions,
  ViewportOptions,
  WarpOptions,
} from 'frameable-interactions';
import {
  useDraw,
  useFrame,
  useHistory,
  usePinch,
  useSelection,
  useSortable,
  useViewport,
  useWarp,
} from '../src';
import { start } from './helpers';

type Options = Record<string, unknown>;

const controller = vi.hoisted(() => ({ options: (): Options => ({}) }));

vi.mock(import('frameable-interactions'), async load => {
  const actual = await load();
  const watched = Object.entries(actual).map(([name, value]) => {
    if (!/^create(\w+Controller|History)$/.test(name)) return [name, value];
    const create = value as (host: { options: () => Options }) => unknown;
    return [
      name,
      (host: { options: () => Options }) => {
        controller.options = host.options;
        return create(host);
      },
    ];
  });
  return Object.fromEntries(watched) as typeof actual;
});

type Values<T> = { [K in keyof Required<T>]: readonly [T[K], T[K]] };

const items = [{ id: 'one' }];
const more = [...items, { id: 'two' }];
const moved = { ...start, x: 99 };
const limits = [{ minWidth: 1 }, { minWidth: 2 }] as const;
const snappers = [() => null, () => null] as const;
const flag = [true, false] as const;
const same = <T>(value: T) => [value, value] as const;
const callback = same(() => undefined);

const frame: Values<FrameOptions> = {
  frame: [start, moved],
  onChange: callback,
  onTransaction: callback,
  constraints: limits,
  snap: snappers,
  snapThreshold: [11, 12],
  dragThreshold: [21, 22],
  pressDelay: [31, 32],
  disabled: [false, true],
  interactiveSelector: ['a', 'b'],
  modifiers: flag,
  keyboardSteps: [{ distance: 1 }, { distance: 2 }],
  onDuplicate: callback,
  onGuidesChange: callback,
  inertia: flag,
};

const draw: Values<DrawOptions> = {
  onDraw: callback,
  defaultSize: [
    { width: 1, height: 1 },
    { width: 2, height: 2 },
  ],
  sizeThreshold: [51, 52],
  constraints: limits,
  snap: snappers,
  snapThreshold: [11, 12],
  dragThreshold: [21, 22],
  modifiers: flag,
  disabled: [false, true],
  interactiveSelector: ['a', 'b'],
};

const pinch: Values<Omit<PinchOptions, 'controllers'>> = {
  frame: [start, moved],
  onChange: callback,
  onTransaction: callback,
  constraints: limits,
  snap: snappers,
  snapThreshold: [11, 12],
  rotationThreshold: [41, 42],
  canStart: same(() => true),
  disabled: [false, true],
};

const selection: Values<SelectionOptions<{ id: string }>> = {
  items: [items, more],
  selected: [['one'], ['two']],
  onChange: callback,
  onTransaction: callback,
  getFrame: same(() => start),
  getId: same(({ id }) => id),
  mode: ['contain', 'intersect'],
  additive: flag,
  disabled: [false, true],
  dragThreshold: [21, 22],
  interactiveSelector: ['a', 'b'],
  viewport: [{ zoom: 1 }, { zoom: 2 }],
};

const sortable: Values<Omit<SortableOptions<{ id: string }>, 'onChange'>> = {
  lists: [[{ id: 'list', items }], [{ id: 'list', items: more }]],
  getFrame: same(() => start),
  getId: same(({ id }) => id),
  getLabel: same(({ id }) => id),
  canDrop: same(() => true),
  onTransaction: callback,
  dragThreshold: [21, 22],
  pressDelay: [31, 32],
  disabled: [false, true],
  interactiveSelector: ['a', 'b'],
};

const viewport: Values<ViewportOptions> = {
  viewport: [
    { zoom: 1, pan: { x: 0, y: 0 } },
    { zoom: 2, pan: { x: 5, y: 0 } },
  ],
  onChange: callback,
  minZoom: [0.1, 0.2],
  maxZoom: [3, 4],
  autoPan: flag,
  bounds: [start, moved],
  touch: flag,
  wheel: ['pan', 'zoom'],
  panOnDrag: ['background', true],
  shortcuts: flag,
  inertia: flag,
  disabled: [false, true],
};

const warp: Values<WarpOptions> = {
  frame: [start, moved],
  warp: [{ nw: { x: 1, y: 0 } }, { nw: { x: 2, y: 0 } }],
  onChange: callback,
  onTransaction: callback,
  dragThreshold: [21, 22],
  disabled: [false, true],
  keyboardSteps: [{ distance: 1 }, { distance: 2 }],
};

const history: Values<HistoryOptions<number>> = {
  value: [1, 2],
  onChange: callback,
  limit: [10, 20],
};

it.each<[string, (options: never) => unknown, object]>([
  ['useFrame', useFrame, frame],
  ['useDraw', useDraw, draw],
  ['usePinch', usePinch, pinch],
  ['useSelection', useSelection, selection],
  ['useSortable', useSortable, sortable],
  ['useViewport', useViewport, viewport],
  ['useWarp', useWarp, warp],
  ['useHistory', useHistory, history],
])('%s reads every option as it is now', (_, use, table) => {
  const values = Object.entries(table as Record<string, readonly [unknown, unknown]>);
  const refs = new Map(
    values
      .filter(([, [before, after]]) => before !== after)
      .map(([name, [before]]) => [name, shallowRef(before)])
  );
  const options = Object.fromEntries(
    values.map(([name, [before]]) => [name, refs.get(name) ?? before])
  );
  const scope = effectScope();
  scope.run(() => use({ onChange: () => undefined, ...options } as never));
  const read = () => Object.fromEntries(values.map(([name]) => [name, controller.options()[name]]));
  expect(read()).toEqual(Object.fromEntries(values.map(([name, [before]]) => [name, before])));
  for (const [name, [, after]] of values) {
    const option = refs.get(name);
    if (option) option.value = after;
  }
  expect(read()).toEqual(Object.fromEntries(values.map(([name, [, after]]) => [name, after])));
  scope.stop();
});
