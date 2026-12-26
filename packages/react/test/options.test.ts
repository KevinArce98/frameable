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
import { expectTypeOf, it } from 'vitest';
import type {
  FrameController,
  TransformerProps,
  UseDrawOptions,
  UseFrameOptions,
  UseHistoryOptions,
  UsePinchOptions,
  UseSelectionOptions,
  UseSortableOptions,
  UseViewportOptions,
  UseWarpOptions,
} from '../src';

type Item = { id: string };
type Missing<Controller, Hook> = Exclude<keyof Controller, keyof Hook>;

it('offers every option of the controllers', () => {
  expectTypeOf<Missing<FrameOptions, UseFrameOptions>>().toEqualTypeOf<'onGuidesChange'>();
  expectTypeOf<Missing<DrawOptions, UseDrawOptions>>().toBeNever();
  expectTypeOf<Missing<PinchOptions, UsePinchOptions>>().toEqualTypeOf<'controllers'>();
  expectTypeOf<Missing<SelectionOptions<Item>, UseSelectionOptions<Item>>>().toBeNever();
  expectTypeOf<Missing<SortableOptions<Item>, UseSortableOptions<Item>>>().toBeNever();
  expectTypeOf<Missing<ViewportOptions, UseViewportOptions>>().toBeNever();
  expectTypeOf<Missing<WarpOptions, UseWarpOptions>>().toBeNever();
  expectTypeOf<Missing<HistoryOptions<Item>, UseHistoryOptions<Item>>>().toBeNever();
});

it('takes either a controller or a frame', () => {
  type Standalone = Pick<UseFrameOptions, 'frame' | 'onChange'>;
  type Controlled = { controller: FrameController };
  expectTypeOf<Standalone>().toExtend<TransformerProps>();
  expectTypeOf<Controlled>().toExtend<TransformerProps>();
  expectTypeOf<Controlled & Standalone>().not.toExtend<TransformerProps>();
});

it('asks for getId only when the items have no id', () => {
  type Named = { name: string };
  expectTypeOf<UseSelectionOptions<Item>>().toHaveProperty('getId').toBeNullable();
  expectTypeOf<UseSelectionOptions<Named>['getId']>().toBeFunction();
});
