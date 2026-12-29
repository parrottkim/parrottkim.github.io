interface MotionState {
  position: number;
  velocity: number;
}

interface SpringConfig {
  decay: number;
  frequency: number;
  restDistance: number;
  restSpeed: number;
}

export const springs = {
  expand: { decay: 8, frequency: 5, restDistance: 0.001, restSpeed: 0.015 },
  collapse: { decay: 13, frequency: 5, restDistance: 0.001, restSpeed: 0.015 },
  selection: { decay: 21, frequency: 5, restDistance: 0.1, restSpeed: 1 },
  press: { decay: 23, frequency: 16, restDistance: 0.001, restSpeed: 0.02 },
  release: { decay: 13, frequency: 19, restDistance: 0.001, restSpeed: 0.02 },
};

export function stepSpring(
  { position, velocity }: MotionState,
  target: number,
  deltaTime: number,
  config: SpringConfig,
): MotionState {
  const { decay, frequency, restDistance, restSpeed } = config;

  const time = Math.max(0, deltaTime);
  const offset = position - target;

  const envelope = Math.exp(-decay * time);
  const cosine = Math.cos(frequency * time);
  const sine = Math.sin(frequency * time) / frequency;

  const displacement = envelope * (offset * cosine + (velocity + decay * offset) * sine);

  const speed =
    envelope *
    (velocity * cosine - (decay * velocity + (decay ** 2 + frequency ** 2) * offset) * sine);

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

// 이동 방향의 앞쪽을 먼저 펼치고 뒤쪽은 부드럽게 따라오도록 한다.
export function selectionShape(velocity: number) {
  const strain = Math.tanh(velocity / 850);
  const stretch = Math.abs(strain);
  return {
    scaleX: 1 + 0.055 * stretch,
    scaleY: 1 - 0.025 * stretch,
    left: 1 - Math.max(0, strain) * 0.12,
    right: 1 + Math.min(0, strain) * 0.12,
  };
}
