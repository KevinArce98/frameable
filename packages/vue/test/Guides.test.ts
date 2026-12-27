import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { describe, expect, it } from 'vitest';
import { Guides } from '../src';
import type { Guide, GuidesProps } from '../src';

const vertical: Guide = { axis: 'x', position: 50, from: 10, to: 110 };
const gap: Guide = { axis: 'x', position: 40, from: 100, to: 124, kind: 'gap' };

function render(props: GuidesProps, attrs: Record<string, unknown> = {}) {
  const wrapper = mount(Guides, { props, attrs });
  return {
    wrapper,
    elements: () => wrapper.findAll<HTMLElement>('div').map(({ element }) => element),
  };
}

describe('Guides', () => {
  it('places one hidden, inert element per guide, in pixels', () => {
    const { elements } = render({ guides: [vertical, gap] });
    expect(
      elements().map(({ style: { left, top, width, height } }) => [left, top, width, height])
    ).toEqual([
      ['49.5px', '10px', '1px', '100px'],
      ['100px', '39.5px', '24px', '1px'],
    ]);
    for (const element of elements()) {
      expect(element.getAttribute('aria-hidden')).toBe('true');
      expect(element.style.pointerEvents).toBe('none');
    }
  });

  it('keeps a hairline at any zoom and extends open guides across the bounds', () => {
    const { elements } = render({
      guides: [{ axis: 'x', position: 50 }],
      zoom: 4,
      bounds: { x: 5, y: 15, width: 300, height: 200, rotation: 0 },
    });
    expect(elements()[0]?.style).toMatchObject({ width: '0.25px', top: '15px', height: '200px' });
  });

  it('labels gaps, skips duplicates and puts its attributes on every guide', () => {
    const { elements } = render(
      { guides: [vertical, { ...vertical }, gap] },
      { class: 'mine', title: 'guide' }
    );
    expect(elements().map(element => [element.className, element.title])).toEqual([
      ['frameable-guide mine', 'guide'],
      ['frameable-guide frameable-guide--gap mine', 'guide'],
    ]);
    expect(elements().map(element => element.getAttribute('data-frameable-gap'))).toEqual([
      null,
      '24',
    ]);
  });

  it('labels equal sizes with their length', () => {
    const { elements } = render({ guides: [{ ...gap, kind: 'size', to: 180 }] });
    const [element] = elements();
    expect(element?.className).toBe('frameable-guide frameable-guide--size');
    expect(element?.getAttribute('data-frameable-size')).toBe('80');
    expect(element?.style).toMatchObject({ left: '100px', width: '80px', height: '1px' });
  });

  it('follows its guides', async () => {
    const { wrapper, elements } = render({ guides: [vertical] });
    await wrapper.setProps({ guides: [] });
    await nextTick();
    expect(elements()).toEqual([]);
  });
});

it('writes the lengths the way the app wants', () => {
  const formatLength = (length: number) => `${length.toFixed(2)} mm`;
  const { elements } = render({ guides: [gap], formatLength });
  expect(elements()[0]?.getAttribute('data-frameable-gap')).toBe('24.00 mm');
});
