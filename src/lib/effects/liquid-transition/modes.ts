export const modes = {
  collapse: 'Collapse',
  breakup: 'Breakup',
  wipe: 'Wipe',
  stack: 'Stack',
  surge: 'Surge',
  converge: 'Converge',
  lens: 'Lens',
  rain: 'Rain',
  dissolve: 'Dissolve',
} as const;

export type TransitionMode = keyof typeof modes;
export type CollapseStyle = 'circle' | 'frame';
export const renderers = ['WebGPU', 'WebGL2', 'WebGL1', 'CSS'] as const;
export type Renderer = (typeof renderers)[number];
export type Backend = 'Auto' | Renderer;
export type BackendStatus = Renderer | '…';
export { durations } from './config.js';
