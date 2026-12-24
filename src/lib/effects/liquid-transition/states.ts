import { writable, readonly } from "svelte/store";

const active = writable(false);

export const transitioning = readonly(active);

export function setTransitioning(value: boolean) {
  active.set(value);
}
