let session = '';
let counter = 0;

export function nextTransactionId(): string {
  session ||= Math.random().toString(36).slice(2, 10);
  counter += 1;
  return `${session}-${counter}`;
}
