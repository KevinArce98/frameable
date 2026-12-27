import type { Transaction } from 'frameable-core';
import { shared } from './shared';

export type Claim = {
  cancel: () => void;
  transaction?: () => Transaction | null;
  isGesture?: boolean;
  isPress?: boolean;
  onPan?: () => void;
  slack?: number;
};

const claimsByPointer = shared('pointers', () => new Map<number, Set<Claim>>());

function claimsOn(pointerId: number): Claim[] {
  return [...(claimsByPointer.get(pointerId) ?? [])];
}

export function claimPointer(pointerId: number, claim: Claim): () => void {
  const claims = claimsByPointer.get(pointerId) ?? new Set<Claim>();
  claimsByPointer.set(pointerId, claims.add(claim));
  return () => {
    claims.delete(claim);
    if (claims.size === 0 && claimsByPointer.get(pointerId) === claims)
      claimsByPointer.delete(pointerId);
  };
}

export function interruptPointers(pointerIds: readonly number[], isPan = false): Transaction[] {
  const interactions = pointerIds.flatMap(claimsOn).filter(({ isGesture }) => !isGesture);
  const transactions = interactions.flatMap(({ transaction }) => transaction?.() ?? []);
  for (const { cancel, onPan } of interactions) (isPan && onPan ? onPan : cancel)();
  return transactions;
}

export function yieldToPan(pointerId: number): boolean {
  const claims = claimsOn(pointerId);
  if (!claims.every(({ isPress }) => isPress)) return false;
  for (const { cancel, onPan = cancel } of claims) onPan();
  return true;
}

export function endPresses(pointerId: number): void {
  for (const { cancel, isPress } of claimsOn(pointerId)) if (isPress) cancel();
}

export function slackOf(pointerId: number): number {
  return Math.max(0, ...claimsOn(pointerId).map(({ slack = 0 }) => slack));
}

export function belongsToGesture(pointerId: number): boolean {
  return claimsOn(pointerId).some(({ isGesture }) => isGesture);
}
