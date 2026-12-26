export const SCENARIOS = [
  { id: 'zoom', label: 'CSS zoom on the parent', hint: 'Applies zoom: 0.6 to the whole stage' },
  { id: 'grid', label: 'Snap to grid', hint: '24 unit grid, position and size' },
  { id: 'layers', label: 'Snap to layers', hint: 'Edges, centers, gaps, sizes, angles' },
  { id: 'lines', label: 'Snap to guide lines', hint: 'Two lines placed by the user' },
  {
    id: 'bounds',
    label: 'Keep inside the artboard',
    hint: 'Bounds for the layers and the selection',
  },
  { id: 'apart', label: 'Keep layers apart', hint: 'A layer stops at the others' },
  { id: 'ratio', label: 'Lock aspect ratio', hint: 'Same as holding shift while resizing' },
  { id: 'flip', label: 'Flip past the opposite edge', hint: 'Mirrors the content of the layer' },
  { id: 'inertia', label: 'Inertia', hint: 'What you throw slows down and stops' },
  { id: 'shape', label: 'Skew and warp', hint: 'Slant from the sides, pull the corners' },
  { id: 'board', label: 'Sortable board', hint: 'Lists next to the artboard' },
] as const;

export type ScenarioId = (typeof SCENARIOS)[number]['id'];

const ON_AT_FIRST: readonly ScenarioId[] = ['layers'];

export function scenariosIn(search: string): Record<ScenarioId, boolean> {
  const listed = new URLSearchParams(search).get('on')?.split(',') ?? ON_AT_FIRST;
  return Object.fromEntries(SCENARIOS.map(({ id }) => [id, listed.includes(id)])) as Record<
    ScenarioId,
    boolean
  >;
}

export function searchFor(scenarios: Record<ScenarioId, boolean>): string {
  const listed = SCENARIOS.filter(({ id }) => scenarios[id]).map(({ id }) => id);
  return `?on=${listed.join(',')}`;
}
