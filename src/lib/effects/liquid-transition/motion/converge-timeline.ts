import { droplets, easing } from "../config.ts";

// 셰이더의 원 16개 중 하나는 웅덩이에 할당한다.
export const dropSlots = 15;
const settings = droplets.converge;
type Random = (id: number) => number;

export function speedAt(time: number) {
  const { start, maxSpeed } = settings.acceleration;
  const t = Math.max(0, (time - start) / (1 - start));
  return 1 + (maxSpeed - 1) * easing.travel(t);
}

function contactTimes(random: Random) {
  const { phases, acceleration, absorb } = settings;
  const { start: boostStart, maxSpeed } = acceleration;
  if (boostStart < 0 || boostStart >= 1 || maxSpeed < 1 || absorb <= 0 || settings.speed <= 0) {
    throw new RangeError("Invalid converge timing");
  }
  const hits = phases.flatMap(({ start, count }, phase) => {
    const last = phase === phases.length - 1;
    const end = last ? 1 - absorb / maxSpeed : phases[phase + 1].start;
    if (!Number.isInteger(count) || count < 1 || start <= 0 || start >= end) {
      throw new RangeError("Invalid converge phase");
    }
    return Array.from({ length: count }, (_, j) => {
      if (last && j === count - 1) return end;
      if (j === 0) return start;
      const jitter = (random(phase * 101 + j) - 0.5) * 0.65;
      const u = (j + jitter) / (last ? count - 1 : count);
      const offset = last ? u + (1 - 1 / maxSpeed) * u * u * (1 - u) : u;
      return start + (end - start) * offset;
    });
  });
  if (hits.length < 2) {
    throw new RangeError("Converge requires at least two drops");
  }
  return hits;
}

function absorptionEnd(hits: number[], i: number) {
  if (i === 0) return hits[0];
  if (i === hits.length - 1) return 1;
  const duration = settings.absorb / speedAt(hits[i]);
  // 다음 방울이 웅덩이에 닿기 전에 슬롯을 비운다.
  const next = hits[i + dropSlots] ?? Infinity;
  return hits[i] + Math.min(duration, (next - hits[i]) * 0.65);
}

export function absorbed(drop: { hit: number; finish: number }, time: number) {
  if (time < drop.hit) return 0;
  if (time >= drop.finish) return 1;
  return easing.travel((time - drop.hit) / (drop.finish - drop.hit));
}

export function createTimeline(shortSide: number, cover: number, random: Random) {
  const { initialSize, leadSize, sizeExponent, minRadius, maxRadius } = settings;
  const hits = contactTimes(random);
  const drops = hits.map((hit, i) => {
    const range = initialSize + (1 - initialSize) * (i / (hits.length - 1));
    const sample = random(i * 5 + 3);
    const size =
      i === 0 ? leadSize[0] + (leadSize[1] - leadSize[0]) * sample : range * sample ** sizeExponent;
    const radius = shortSide * (minRadius + (maxRadius - minRadius) * size);
    return { hit, finish: absorptionEnd(hits, i), radius };
  });

  // 선두 방울 외에는 반경 제곱의 누적합으로 면적을 보존한다. 공통 인자 π는 상쇄된다.
  const initial = drops[0].radius ** 2;
  const area = [0];
  for (let i = 1; i < drops.length; i++) {
    area.push(area[i - 1] + drops[i].radius ** 2);
  }
  const total = area[area.length - 1];

  function firstPending(time: number) {
    let lo = 0;
    let hi = hits.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (hits[mid] <= time) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    return lo;
  }

  function poolAt(time: number, pending = firstPending(time)) {
    if (!pending) return 0;
    // 역재생에서도 마지막으로 도착한 방울만 부분적으로 흡수된 상태일 수 있다.
    const from = Math.max(1, pending - dropSlots);
    let merged = area[from - 1];
    for (let i = from; i < pending; i++) {
      merged += drops[i].radius ** 2 * absorbed(drops[i], time);
    }
    return Math.sqrt(initial + (cover ** 2 - initial) * (merged / total));
  }

  return { drops, firstPending, poolAt };
}
