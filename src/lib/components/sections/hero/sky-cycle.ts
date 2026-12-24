// A reversible playhead keeps the moving twilight boundary in place on reversal.
export function createSkyCycle(initialDark: boolean) {
  let phase = Number(initialDark);
  let target = phase;
  let sweep = initialDark ? -1 : 1;
  let last: number | undefined;
  return {
    get sweep() { return sweep; },
    setDark(dark: boolean) {
      // Only start a new sweep at an endpoint. Mid-flight reversals retrace it.
      if (phase === 0 || phase === 1) sweep = dark ? 1 : -1;
      target = Number(dark);
      last = undefined;
    },
    advance(now: number, motion: boolean) {
      const step = Math.min(100, now - (last ?? now)) / 2200;
      last = now;
      phase = motion ? phase + Math.sign(target - phase) * Math.min(step, Math.abs(target - phase)) : target;
      return phase * phase * (3 - 2 * phase);
    },
  };
}
