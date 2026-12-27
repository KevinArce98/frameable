export function evenIfItThrows(work: () => void, then: () => void): void {
  try {
    work();
  } finally {
    then();
  }
}
