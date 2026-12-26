import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Guides } from '../src';
import type { Frame, Guide, GuidesProps } from '../src';

function renderGuides(props: GuidesProps) {
  const { container } = render(<Guides {...props} />);
  return [...container.children] as HTMLElement[];
}

const box = ({ style: { left, top, width, height } }: HTMLElement) => ({
  left,
  top,
  width,
  height,
});

const vertical: Guide = { axis: 'x', position: 50, from: 10, to: 110 };
const horizontal: Guide = { axis: 'y', position: 30, from: 0, to: 80, kind: 'align' };
const gap: Guide = { axis: 'x', position: 40, from: 100, to: 124, kind: 'gap' };

describe('Guides', () => {
  it('renders nothing without guides', () => {
    expect(renderGuides({ guides: [] })).toEqual([]);
  });

  it('places one hidden, inert element per guide', () => {
    const elements = renderGuides({ guides: [vertical, horizontal, gap] });
    expect(elements.map(box)).toEqual([
      { left: '49.5px', top: '10px', width: '1px', height: '100px' },
      { left: '0px', top: '29.5px', width: '80px', height: '1px' },
      { left: '100px', top: '39.5px', width: '24px', height: '1px' },
    ]);
    for (const element of elements) {
      expect(element.getAttribute('aria-hidden')).toBe('true');
      expect(element.style.position).toBe('absolute');
      expect(element.style.pointerEvents).toBe('none');
    }
  });

  it('keeps a hairline thickness at any zoom', () => {
    const [element] = renderGuides({ guides: [vertical], zoom: 4 });
    expect(element?.style.width).toBe('0.25px');
  });

  it('extends open guides across the bounds', () => {
    const bounds: Frame = { x: 5, y: 15, width: 300, height: 200, rotation: 0 };
    const [element] = renderGuides({ guides: [{ axis: 'x', position: 50 }], bounds });
    expect(element && box(element)).toMatchObject({ top: '15px', height: '200px' });
  });

  it('marks gaps apart from alignments and adds the custom class', () => {
    const elements = renderGuides({ guides: [vertical, gap], className: 'mine' });
    expect(elements.map(element => element.className)).toEqual([
      'frameable-guide mine',
      'frameable-guide frameable-guide--gap mine',
    ]);
  });

  it.each([
    [{ from: 100, to: 124 }, '24'],
    [{ from: 0, to: 12.345 }, '12.3'],
    [{ from: 0.1, to: 0.3 }, '0.2'],
    [{ from: 50, to: 20 }, '30'],
    [{}, null],
  ])('labels the gap %o as %s', (range, label) => {
    const [element] = renderGuides({ guides: [{ axis: 'y', position: 1, kind: 'gap', ...range }] });
    expect(element?.getAttribute('data-frameable-gap')).toBe(label);
  });

  it('does not label alignments', () => {
    const [element] = renderGuides({ guides: [vertical] });
    expect(element?.hasAttribute('data-frameable-gap')).toBe(false);
  });

  it('skips exact duplicates only', () => {
    const guides: Guide[] = [
      vertical,
      { ...vertical },
      { ...vertical, kind: 'align' },
      { ...vertical, kind: 'gap' },
      { ...vertical, to: 111 },
      { ...vertical, axis: 'y' },
    ];
    expect(renderGuides({ guides })).toHaveLength(4);
  });
});

it('measures equal sizes with their own class and length', () => {
  const guide = { axis: 'x', position: 10, from: 0, to: 120.04, kind: 'size' } as const;
  const { container } = render(<Guides guides={[guide]} />);
  const line = container.querySelector('.frameable-guide--size');
  expect(line?.getAttribute('data-frameable-size')).toBe('120');
  expect(line?.hasAttribute('data-frameable-gap')).toBe(false);
});

it('writes the lengths the way the app wants', () => {
  const guides: Guide[] = [{ axis: 'x', position: 0, from: 10, to: 34.5, kind: 'gap' }];
  const format = (length: number) => `${length.toFixed(2)} mm`;
  const { container } = render(<Guides guides={guides} formatLength={format} />);
  expect(container.querySelector('[data-frameable-gap="24.50 mm"]')).not.toBeNull();
});
