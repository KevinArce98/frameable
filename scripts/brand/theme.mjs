export const COLORS = {
  stage: '#2454ff',
  strip: '#1a3fd1',
  ruler: '#1f49e6',
  span: '#5b80ff',
  tick: '#a9bdff',
  fill: '#ffffff14',
  ink: '#ffffff',
  quiet: '#c3d0ff',
  guide: '#ffd60a',
  cursor: '#0b1020',
};

export const MUTED = {
  ...COLORS,
  stage: '#3b4254',
  strip: '#2d3343',
  quiet: '#c5ccdb',
};

export const HANDLE_SIZE = 14;

export const cursorShape = `<path d="M0 0V29L7.6 22.2L12.6 33.6L18 31.2L13 20H23Z" fill="${COLORS.cursor}" stroke="${COLORS.ink}" stroke-width="2.5" stroke-linejoin="round"/>`;
