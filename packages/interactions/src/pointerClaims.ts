import type { Transaction } from 'frameable-core';

type Claim = {
  cancel: () => void;
  transaction?: () => Transaction | null;
  isGesture?: boolean;
};

const claimsByPointer = new Map<number, Set<Claim>>();

export function claimPointer(pointerId: number, claim: Claim): () => void {
  const claims = claimsByPointer.get(pointerId) ?? new Set<Claim>();
  claimsByPointer.set(pointerId, claims.add(claim));
  return () => {
    claims.delete(claim);
    if (claims.size === 0 && claimsByPointer.get(pointerId) === claims)
      claimsByPointer.delete(pointerId);
  };
}

export function interruptPointers(pointerIds: readonly number[]): Transaction[] {
  const interactions = pointerIds
    .flatMap(pointerId => [...(claimsByPointer.get(pointerId) ?? [])])
    .filter(({ isGesture }) => !isGesture);
  const transactions = interactions.flatMap(({ transaction }) => transaction?.() ?? []);
  for (const { cancel } of interactions) cancel();
  return transactions;
}

export function belongsToGesture(pointerId: number): boolean {
  return [...(claimsByPointer.get(pointerId) ?? [])].some(({ isGesture }) => isGesture);
}
