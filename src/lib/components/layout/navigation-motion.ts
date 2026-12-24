// Exact damped spring step in seconds. Keep velocity when a navigation reverses.
export function stepNavigation(position: number, velocity: number, open: boolean, dt: number) {
  return spring(position, velocity, open ? 1 : 0, dt, open ? 14 : 22, open ? 10 : 6);
}

export function stepSelection(position: number, velocity: number, target: number, dt: number) {
  return spring(position, velocity, target, dt, 19, 15);
}

function spring(position: number, velocity: number, target: number, dt: number, decay: number, frequency: number) {
  const offset = position - target;
  const envelope = Math.exp(-decay * dt);
  const cosine = Math.cos(frequency * dt);
  const sine = Math.sin(frequency * dt) / frequency;
  const displacement = envelope * (offset * cosine + (velocity + decay * offset) * sine);
  const speed = envelope * (velocity * cosine -
    (decay * velocity + (decay ** 2 + frequency ** 2) * offset) * sine);

  if (Math.abs(displacement) < 0.0005 && Math.abs(speed) < 0.015) {
    return { position: target, velocity: 0 };
  }
  return { position: target + displacement, velocity: speed };
}
