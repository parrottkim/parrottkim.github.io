import { derived, writable } from "svelte/store";

type Phase = "idle" | "source" | "destination";
const phase = writable<Phase>("idle");

export const setTransitionPhase = phase.set;
export const transitioning = derived(phase, (value) => value !== "idle");
export const showDestination = derived(phase, (value) => value !== "source");
