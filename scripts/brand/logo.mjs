import { COLORS } from './theme.mjs';

export function renderLogo() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" role="img" aria-label="frameable"><rect width="64" height="64" rx="14" fill="${COLORS.stage}"/><g transform="rotate(-6 32 32)" fill="${COLORS.ink}"><path d="M16 48V16H48V25H25.5V30H36V39H25.5V48Z"/><rect x="38" y="38" width="10" height="10" rx="1.5"/></g></svg>`;
}
