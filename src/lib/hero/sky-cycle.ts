export function createSkyCycle(initialDark: boolean) {
  let phase = Number(initialDark);
  let target = phase;
  let sweep = initialDark ? -1 : 1;
  let lastTime: number | undefined;
  return {
    get animating() {
      return phase !== target;
    },
    get sweep() {
      return sweep;
    },
    setDark(dark: boolean) {
      // 도중에 방향을 바꾸면 같은 경로를 되짚는다.
      if (phase === 0 || phase === 1) {
        sweep = dark ? 1 : -1;
      }
      target = Number(dark);
      lastTime = undefined;
    },
    advance(now: number, motion: boolean) {
      const step = Math.min(100, now - (lastTime ?? now)) / 2200;
      lastTime = now;
      if (!motion) {
        phase = target;
        return phase;
      }

      const remaining = target - phase;
      phase += Math.sign(remaining) * Math.min(step, Math.abs(remaining));
      return phase * phase * (3 - 2 * phase);
    },
  };
}
