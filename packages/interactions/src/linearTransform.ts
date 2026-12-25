import { identity, multiply, scaling } from 'frameable-core';
import { rotationMatrix } from 'frameable-core/internal';
import type { Matrix } from 'frameable-core';

function ownLinearTransform({ rotate, scale, transform }: CSSStyleDeclaration): Matrix {
  const angle = Number(rotate?.replace('deg', '')) || 0;
  const [scaleX = 1, scaleY = scaleX] =
    scale && scale !== 'none' ? scale.split(' ').map(Number) : [];
  const [, is3d, list] = /^matrix(3d)?\((.+)\)$/.exec(transform) ?? [];
  const values = list?.split(',').map(Number) ?? [];
  if (is3d) values.splice(2, 2);
  const [a = 1, b = 0, c = 0, d = 1] = values;
  return multiply(multiply(rotationMatrix(angle), scaling(scaleX, scaleY)), {
    ...identity,
    a,
    b,
    c,
    d,
  });
}

export function accumulatedLinearTransform(element: Element): Matrix {
  let total = identity;
  let node: Element | null | undefined = element;
  while (node) {
    total = multiply(ownLinearTransform(getComputedStyle(node)), total);
    node = node.parentElement ?? (node.parentNode as ShadowRoot | null)?.host;
  }
  return total;
}
