import { droplets, easing } from '../config.js';

const { rows, columns, size } = droplets.breakup;
if (!Number.isInteger(rows) || !Number.isInteger(columns) ||
    rows < 1 || columns < 1 || rows * columns > 16) {
  throw new RangeError('Breakup requires 1–16 droplets');
}

const grid = Array.from({ length: rows * columns }, (_, index) => {
  const col = index % columns;
  const row = Math.floor(index / columns);
  return {
    x: (col + 0.5 + (row % 2 ? 0.14 : -0.14)) / columns,
    y: (row + 0.5 + (col % 2 ? -0.09 : 0.09)) / rows,
    order: (col + 0.42 * row) / Math.max(1, columns - 1 + 0.42 * (rows - 1)),
  };
});

// Assign each sample, including the viewport edges, to its nearest center.
// One sample diagonal of padding covers the gaps between samples.
function coverage(width: number, height: number) {
  const centers = grid.map(({ x, y, order }) => ({
    x: x * width, y: y * height, order, radius: 0,
  }));
  const stepsX = 40, stepsY = 24;
  const padding = Math.hypot(width / stepsX, height / stepsY);
  for (let row = 0; row <= stepsY; row++) {
    const y = row * height / stepsY;
    for (let col = 0; col <= stepsX; col++) {
      const x = col * width / stepsX;
      let nearest = centers[0];
      let distance = Infinity;
      for (const center of centers) {
        const d = Math.hypot(x - center.x, y - center.y);
        if (d < distance) {
          nearest = center;
          distance = d;
        }
      }
      nearest.radius = Math.max(nearest.radius, distance);
    }
  }
  for (const center of centers) {
    center.radius = (center.radius + padding) * Math.max(1, size);
  }
  return { width, height, centers };
}

let layout: ReturnType<typeof coverage> | undefined;

export function breakup(
  width: number, height: number, progress: number,
  add: (x: number, y: number, radius: number, dx: number, dy: number) => void,
) {
  if (layout?.width !== width || layout.height !== height) layout = coverage(width, height);
  const shortSide = Math.min(width, height);
  for (const center of layout.centers) {
    const age = Math.max(0, Math.min(1, (progress - 0.35 * center.order) / 0.65));
    const release = 0.4 * age + 0.6 * easing.travel(age);
    const radius = center.radius * (1 - release);
    if (radius <= 0.5) continue;
    const dx = 0.006 * shortSide * release;
    const dy = 0.003 * shortSide * release;
    add(center.x + dx, center.y + dy, radius, dx, dy);
  }
}
