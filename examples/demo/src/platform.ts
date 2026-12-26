const isApple = /Mac|iPhone|iPad/.test(navigator.platform);

export const COMMAND = isApple
  ? { symbol: '⌘', name: 'Command' }
  : { symbol: 'ctrl', name: 'Control' };
