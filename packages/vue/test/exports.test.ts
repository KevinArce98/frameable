import * as core from 'frameable-core';
import { expect, it } from 'vitest';
import * as api from '../src';

it('exports what the last release promised, and nothing by accident', () => {
  expect(Object.keys(api).sort()).toMatchSnapshot();
});

it('exports all of the core', () => {
  expect(Object.keys(core).filter(name => !(name in api))).toEqual([]);
});
