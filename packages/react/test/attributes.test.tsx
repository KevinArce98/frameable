import { render } from '@testing-library/react';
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
import { start } from './helpers';

const items = [{ id: 'one' }];
const lists = [{ id: 'list', label: 'To do', items }];
const options = { frame: start, onChange: () => undefined };
const getFrame = () => start;

function Everything({ disabled = false }: { disabled?: boolean }) {
  const box = useFrame({ ...options, disabled, label: 'Card' });
  const group = useGroup({ items, getFrame, onChange: () => undefined, disabled });
  const pinch = usePinch({ ...options, disabled });
  const selection = useSelection({ ...options, items, getFrame, selected: ['one'], disabled });
  const draw = useDraw({ onDraw: () => undefined, disabled });
  const list = useSortable({ ...options, lists, getFrame, disabled });
  const warp = useWarp({ ...options, disabled });
  const { getLiveRegionProps } = useAnnouncer();
  return (
    <>
      <div id="useFrame getKeyboardProps" {...box.getKeyboardProps()} />
      <div id="useFrame getDragProps" {...box.getDragProps()} />
      <div id="useFrame getHandleProps" {...box.getHandleProps('se')} />
      <div id="useFrame getRotateProps" {...box.getRotateProps()} />
      <div id="useFrame getSkewProps" {...box.getSkewProps('n')} />
      <div id="useGroup getKeyboardProps" {...group.getKeyboardProps()} />
      <div id="usePinch getPinchProps" {...pinch.getPinchProps()} />
      <div id="useSelection getSurfaceProps" {...selection.getSurfaceProps()} />
      <div id="useSelection getItemProps" {...selection.getItemProps({ id: 'one' })} />
      <div
        id="useSelection getItemProps, not selected"
        {...selection.getItemProps({ id: 'two' })}
      />
      <div id="useDraw getDrawProps" {...draw.getDrawProps()} />
      <div id="useSortable getListProps" {...list.getListProps('list')} />
      <div {...list.getItemProps({ id: 'one' })} />
      <div id="useWarp getCornerProps" {...warp.getCornerProps('nw')} />
      <div id="useAnnouncer getLiveRegionProps" {...getLiveRegionProps()} />
      <Transformer {...options} disabled={disabled} label="Outline" skew />
    </>
  );
}

it.each(['enabled', 'disabled'])(
  'gives %s elements the attributes that the docs promise',
  state => {
    const { container } = render(<Everything disabled={state === 'disabled'} />);
    return expect(attributesIn(container)).toMatchFileSnapshot(attributesFile(state));
  }
);
