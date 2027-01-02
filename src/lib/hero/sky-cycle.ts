const duration = 4800;
const ramp = 0.16;

// 양 끝에서만 가감속해 황혼 구간의 시간은 일정하게 흐른다.
function skyProgress(time: number) {
  const edge = Math.min(time, 1 - time);
  const distance = edge < ramp ? (edge * edge) / (2 * ramp) : edge - ramp / 2;
  const progress = distance / (1 - ramp);
  return time < 0.5 ? progress : 1 - progress;
}

export function createSkyCycle(initialDark: boolean) {
  let phase = initialDark ? duration : 0;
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
      if (phase === 0 || phase === duration) {
        sweep = dark ? 1 : -1;
      }
      target = dark ? duration : 0;
      lastTime = undefined;
    },
    advance(now: number, motion: boolean) {
      const step = Math.max(0, Math.min(100, now - (lastTime ?? now)));
      lastTime = now;
      if (!motion) {
        phase = target;
        return phase / duration;
      }

      const remaining = target - phase;
      phase += Math.sign(remaining) * Math.min(step, Math.abs(remaining));
      return skyProgress(phase / duration);
    },
  };
}
