import { defineComponent, h } from 'vue';
import { expect, it } from 'vitest';
import {
  Transformer,
  useAnnouncer,
  useDraw,
  useFrame,
  useGroup,
  usePinch,
  useSelection,
  useSortable,
  useWarp,
} from '../src';
import { attributesFile, attributesIn } from '../../interactions/test/attributes';
import { attach, start } from './helpers';

const items = [{ id: 'one' }];
const lists = [{ id: 'list', label: 'To do', items }];
const options = { frame: start, onChange: () => undefined };
const getFrame = () => start;

const everything = (disabled: boolean) =>
  defineComponent(() => {
    const box = useFrame({ ...options, disabled, label: 'Card' });
    const group = useGroup({ items, getFrame, onChange: () => undefined, disabled });
    const pinch = usePinch({ ...options, disabled });
    const selection = useSelection({ ...options, items, getFrame, selected: ['one'], disabled });
    const draw = useDraw({ onDraw: () => undefined, disabled });
    const list = useSortable({ ...options, lists, getFrame, disabled });
    const warp = useWarp({ ...options, disabled });
    const { getLiveRegionProps } = useAnnouncer();
    return () => [
      h('div', { id: 'useFrame getKeyboardProps', ...box.getKeyboardProps() }),
      h('div', { id: 'useFrame getDragProps', ...box.getDragProps() }),
      h('div', { id: 'useFrame getHandleProps', ...box.getHandleProps('se') }),
      h('div', { id: 'useFrame getRotateProps', ...box.getRotateProps() }),
      h('div', { id: 'useFrame getSkewProps', ...box.getSkewProps('n') }),
      h('div', { id: 'useGroup getKeyboardProps', ...group.getKeyboardProps() }),
      h('div', { id: 'usePinch getPinchProps', ...pinch.getPinchProps() }),
      h('div', { id: 'useSelection getSurfaceProps', ...selection.getSurfaceProps() }),
      h('div', { id: 'useSelection getItemProps', ...selection.getItemProps({ id: 'one' }) }),
      h('div', {
        id: 'useSelection getItemProps, not selected',
        ...selection.getItemProps({ id: 'two' }),
      }),
      h('div', { id: 'useDraw getDrawProps', ...draw.getDrawProps() }),
      h('div', { id: 'useSortable getListProps', ...list.getListProps('list') }),
      h('div', list.getItemProps({ id: 'one' })),
      h('div', { id: 'useWarp getCornerProps', ...warp.getCornerProps('nw') }),
      h('div', { id: 'useAnnouncer getLiveRegionProps', ...getLiveRegionProps() }),
      h(Transformer, { ...options, disabled, label: 'Outline', skew: true }),
    ];
  });

it.each(['enabled', 'disabled'])(
  'gives %s elements the attributes that the docs promise',
  state => {
    const wrapper = attach(everything(state === 'disabled'));
    return expect(attributesIn(wrapper.element.parentElement ?? document)).toMatchFileSnapshot(
      attributesFile(state)
    );
  }
);
