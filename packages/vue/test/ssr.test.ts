import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it('imports and renders on a server without a window', async () => {
  vi.stubGlobal('window', undefined);
  vi.stubGlobal('document', undefined);
  vi.resetModules();
  const { createSSRApp, defineComponent, h, ref } = await import('vue');
  const { renderToString } = await import('vue/server-renderer');
  const {
    Guides,
    Surface,
    Transformer,
    useAnnouncer,
    useFrame,
    useGroup,
    usePinch,
    useSelection,
    useSortable,
    useViewport,
    useWarp,
  } = await import('../src');
  const frame = ref({ x: 1, y: 2, width: 3, height: 4, rotation: 0 });
  const onChange = () => undefined;
  const App = defineComponent(() => {
    const items = [{ id: 'a', frame: frame.value }];
    const getFrame = (item: { frame: typeof frame.value }) => item.frame;
    const box = useFrame({ frame, onChange });
    const group = useGroup({ items, getFrame, onChange });
    const pinch = usePinch({ ...group.getPinchOptions(), controller: [group, box] });
    const selection = useSelection({ items, getFrame, selected: ['a'], onChange });
    const { getLiveRegionProps } = useAnnouncer();
    const { panState } = useViewport({ viewport: {}, onChange });
    const { getItemProps } = useSortable({ lists: [{ id: 'list', items }], getFrame, onChange });
    const { getCornerProps } = useWarp({ frame, onChange });
    return () =>
      h('main', pinch.getPinchProps(), [
        h(Surface, { ...selection.getSurfaceProps(), viewport: { zoom: 2 } }, () => [
          h('div', { ...box.getDragProps(), ...selection.getItemProps(items[0]!) }),
          h(Transformer, { frame: frame.value, onChange }),
          h(Transformer, group.getTransformerProps()),
          h(Guides, { guides: [{ axis: 'x', position: 5 }] }),
        ]),
        h('div', getLiveRegionProps()),
        h('output', panState.value),
        items.map(item => h('i', getItemProps(item))),
        h('b', getCornerProps('nw')),
      ]);
  });
  const html = await renderToString(createSSRApp(App));
  expect(html).toContain('left:1px;top:2px;width:3px;height:4px');
  expect(html).toContain('data-frameable-selected');
  expect(html).toContain('frameable-guide');
  expect(html).toContain('<output>idle</output>');
  expect(html).toContain('data-frameable-sortable="a"');
  expect(html).toContain('data-frameable-corner="nw"');
});
