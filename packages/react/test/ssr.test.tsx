import { act } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import {
  Guides,
  Surface,
  Transformer,
  useAnnouncer,
  useDraw,
  useFrame,
  useGroup,
  useHistory,
  usePinch,
  useSelection,
  useSortable,
  useViewport,
  useWarp,
} from '../src';

const frame = { x: 1, y: 2, width: 30, height: 40, rotation: 0 };
const items = [{ id: 'a', frame }];
const getFrame = () => frame;
const onChange = () => undefined;

function App() {
  const box = useFrame({ frame, onChange, pressDelay: 200 });
  const group = useGroup({ items, getFrame, onChange });
  const pinch = usePinch({ ...group.getPinchOptions() });
  const selection = useSelection({ items, getFrame, selected: ['a'], onChange });
  const draw = useDraw({ onDraw: onChange });
  const list = useSortable({ lists: [{ id: 'list', items }], getFrame, onChange });
  const warp = useWarp({ frame, onChange });
  const history = useHistory({ value: frame, onChange });
  const { panState } = useViewport({ viewport: {}, onChange, panOnDrag: true });
  const { getLiveRegionProps } = useAnnouncer();
  return (
    <main>
      <Surface
        viewport={{ zoom: 2 }}
        {...selection.getSurfaceProps(draw.getDrawProps(pinch.getPinchProps()))}
      >
        <div
          {...box.getDragProps(box.getKeyboardProps(selection.getItemProps({ id: 'a', frame })))}
        />
        <Transformer frame={frame} onChange={onChange} skew />
        <Transformer {...group.getTransformerProps()} />
        <Guides guides={[{ axis: 'x', position: 5 }]} />
        <span {...warp.getCornerProps('nw')} />
      </Surface>
      <div {...list.getListProps('list')} />
      {items.map(item => (
        <i key={item.id} {...list.getItemProps(item)} />
      ))}
      <output>{`${panState} ${history.canUndo}`}</output>
      <div {...getLiveRegionProps()} />
    </main>
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

it('renders on a server without a window and hydrates to the same markup', async () => {
  vi.stubGlobal('window', undefined);
  vi.stubGlobal('document', undefined);
  const html = renderToString(<App />);
  vi.unstubAllGlobals();
  expect(html).toContain('frameable-transformer');
  expect(html).toContain('ready false');

  const problems = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const root = document.createElement('div');
  root.innerHTML = html;
  document.body.append(root);
  const before = root.innerHTML;
  await act(async () => {
    hydrateRoot(root, <App />);
  });
  expect(problems).not.toHaveBeenCalled();
  expect(root.innerHTML).toBe(before);
  problems.mockRestore();
});
