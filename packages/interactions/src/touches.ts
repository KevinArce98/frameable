type Touch = { readonly pointerId: number };

const claimed = new Set<number>();

export function claimTouches(touches: readonly Touch[]): void {
  for (const { pointerId } of touches) claimed.add(pointerId);
}

export function releaseTouches(touches: readonly Touch[]): void {
  for (const { pointerId } of touches) claimed.delete(pointerId);
}

export function isClaimed({ pointerId }: Touch): boolean {
  return claimed.has(pointerId);
}
