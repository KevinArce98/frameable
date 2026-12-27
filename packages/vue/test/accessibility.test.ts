import { expect, it } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
import { Transformer, useFrame, useSelection, useSortable, useWarp } from '../src';
import type { Frame } from '../src';
import { attach } from './helpers';

const frame: Frame = { x: 0, y: 0, width: 30, height: 60, rotation: 0 };
const items = [{ id: 'a', frame }];

it('returns the same attributes as the React hooks', async () => {
  const disabled = ref(false);
  const onChange = () => undefined;
  const wrapper = attach(
    defineComponent(() => {
      const getFrame = (item: { frame: Frame }) => item.frame;
      const box = useFrame({ frame, onChange, disabled });
      const sel = useSelection({ items, selected: ['a'], onChange, getFrame });
      const sort = useSortable({ lists: [{ id: 'l', items }], getFrame, onChange, disabled });
      const warp = useWarp({ frame, onChange, disabled });
      return () => [
        h('div', { id: 'box', ...box.getDragProps(), ...box.getKeyboardProps() }),
        h('div', { id: 'item', ...sel.getItemProps(items[0]!) }),
        h('div', { ...sort.getItemProps(items[0]!), id: 'card' }),
        h('div', { id: 'corner', ...warp.getCornerProps('nw') }),
        h(Transformer, { frame, zoom: 2 }),
      ];
    })
  );
  const attribute = (id: string, name: string) => wrapper.get(`#${id}`).attributes(name);
  expect(attribute('item', 'aria-description')).toBe('selected');
  for (const id of ['box', 'card', 'corner']) {
    expect(attribute(id, 'aria-keyshortcuts')).toBeTruthy();
    expect(attribute(id, 'aria-disabled')).toBeUndefined();
    expect(attribute(id, 'style')).toContain('touch-action: none');
  }
  const root = wrapper.get('.frameable-transformer').element as HTMLElement;
  expect(root.style.getPropertyValue('--frameable-room')).toBe('20px');
  disabled.value = true;
  await nextTick();
  for (const id of ['box', 'card', 'corner']) {
    expect(attribute(id, 'aria-disabled')).toBe('true');
    expect(attribute(id, 'style') ?? '').not.toContain('touch-action');
  }
  wrapper.unmount();
});

it('links a list with its items', () => {
  const wrapper = attach(
    defineComponent(() => {
      const sort = useSortable({
        lists: [{ id: 'todo', label: 'To do', items }],
        getFrame: item => item.frame,
        onChange: () => undefined,
      });
      return () => [
        h('section', sort.getListProps('todo')),
        h('article', sort.getItemProps(items[0]!)),
      ];
    })
  );
  const list = wrapper.get('section');
  const item = wrapper.get('article');
  expect(list.attributes('aria-label')).toBe('To do');
  expect(item.attributes('role')).toBe('listitem');
  expect(list.attributes('aria-owns')).toBe(item.attributes('id'));
  wrapper.unmount();
});
