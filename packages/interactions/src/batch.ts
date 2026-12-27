export type Batch = (work: () => void) => void;

const runAtOnce: Batch = work => work();

export function onNextFrame(
  view: Window,
  work: (now: number) => void,
  batch: Batch = runAtOnce
): number {
  return view.requestAnimationFrame(now => batch(() => work(now)));
}
