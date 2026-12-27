import { expect, it } from 'vitest';
import * as api from '../src';

it('exports what the last release promised, and nothing by accident', () => {
  expect(Object.keys(api).sort()).toMatchSnapshot();
});
