export interface MotionState {
  position: number;
  velocity: number;
}

interface SpringConfig {
  decay: number;
  frequency: number;
  restDistance: number;
  restSpeed: number;
}

const EXPAND: SpringConfig = {
  decay: 8,
  frequency: 5,
  restDistance: 0.001,
  restSpeed: 0.015,
};

const COLLAPSE: SpringConfig = {
  decay: 13,
  frequency: 5,
  restDistance: 0.001,
  restSpeed: 0.015,
};

const SELECTION: SpringConfig = {
  decay: 16,
  frequency: 13,
  restDistance: 0.1,
  restSpeed: 1,
};

export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function smoothstep(value: number): number {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
}

export function stepNavigation(
  position: number,
  velocity: number,
  open: boolean,
  dt: number,
): MotionState {
  return spring(position, velocity, Number(open), dt, open ? EXPAND : COLLAPSE);
}

export function stepSelection(
  position: number,
  velocity: number,
  target: number,
  dt: number,
): MotionState {
  return spring(position, velocity, target, dt, SELECTION);
}

function spring(
  position: number,
  velocity: number,
  target: number,
  dt: number,
  config: SpringConfig,
): MotionState {
  const { decay, frequency, restDistance, restSpeed } = config;

  const time = Math.max(0, dt);
  const offset = position - target;

  const envelope = Math.exp(-decay * time);
  const cosine = Math.cos(frequency * time);
  const sine = Math.sin(frequency * time) / frequency;

  const displacement =
    envelope * (offset * cosine + (velocity + decay * offset) * sine);

  const speed =
    envelope *
    (velocity * cosine -
      (decay * velocity + (decay ** 2 + frequency ** 2) * offset) * sine);

  if (Math.abs(displacement) <= restDistance && Math.abs(speed) <= restSpeed) {
    return {
      position: target,
      velocity: 0,
    };
  }

  return {
    position: target + displacement,
    velocity: speed,
  };
}
