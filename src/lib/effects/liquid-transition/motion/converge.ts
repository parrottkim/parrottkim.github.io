import { droplets, glass, merge } from "../config.ts";
import { absorbed, createTimeline, dropSlots, speedAt } from "./converge-timeline.ts";

// 크기 변경과 탐색 이후에도 난수 표본 번호를 유지한다.
function seededRandom(seed: number) {
  return (id: number) => {
    const value = Math.sin(id * 127.1 + seed * 311.7) * 43758.5453;
    return value - Math.floor(value);
  };
}

type Timeline = ReturnType<typeof createTimeline>;
type Contact = Timeline["drops"][number];

function viewport(width: number, height: number) {
  const cx = width / 2;
  const cy = height / 2;
  const shortSide = Math.min(width, height);
  const corner = Math.hypot(cx, cy);
  const rim = glass.thickness.px + 1;
  return { cx, cy, shortSide, corner, cover: corner + rim, bridge: merge.converge * shortSide };
}

type Viewport = ReturnType<typeof viewport>;

// 접촉 순간에도 노출되는 둘레 지점을 고른다.
function pathToPool(
  { cx, cy, shortSide, corner }: Viewport,
  pool: number,
  radius: number,
  index: number,
  random: ReturnType<typeof seededRandom>,
) {
  const id = index * 5;
  const clearance = Math.min(corner - 0.01, pool + Math.min(3 * radius, 0.7 * (corner - pool)));
  const horizontal = cx - Math.sqrt(Math.max(0, clearance ** 2 - cy ** 2));
  const vertical = cy - Math.sqrt(Math.max(0, clearance ** 2 - cx ** 2));
  const along = random(id + 2) * (horizontal + vertical);
  const x = (along < horizontal ? cx - along : cx) * (random(id + 6.3) < 0.5 ? -1 : 1);
  const y =
    (along < horizontal ? cy : cy - (along - horizontal)) * (random(id + 7.7) < 0.5 ? -1 : 1);
  const edge = Math.hypot(x, y);
  const dx = x / edge;
  const dy = y / edge;
  const start = 1 / Math.max(Math.abs(dx) / (cx + radius), Math.abs(dy) / (cy + radius));
  const target = index === 0 ? 0 : Math.min(edge, pool + radius);
  const bend =
    (2 * random(id + 4) - 1) * Math.min(droplets.converge.bend * shortSide, (edge - target) * 0.18);
  return { dx, dy, start, target, bend };
}

function launchTime(contacts: Contact[], i: number, travel: number) {
  if (i === 0) return 0;
  if (i === 1) return contacts[0].hit;
  const hit = contacts[i].hit;
  const available = contacts[i - dropSlots]?.finish ?? 0;
  const earliest = contacts[0].hit + (hit - contacts[1].hit) * 0.5;
  const launch = Math.max(available, hit - travel, earliest);
  return hit - (hit - launch) / speedAt(launch);
}

export function buildFlow(width: number, height: number, seed: number) {
  const view = viewport(width, height);
  const random = seededRandom(seed);
  const timeline = createTimeline(view.shortSide, view.cover, random);
  const paths = timeline.drops.map((contact, i) => {
    const pool = i === 0 ? 0 : timeline.poolAt(contact.hit);
    const path = pathToPool(view, pool, contact.radius, i, random);
    const travel = (path.start - path.target) / (view.corner * droplets.converge.speed);
    const launch = launchTime(timeline.drops, i, travel);
    return { ...contact, ...path, launch, flight: contact.hit - launch };
  });
  return { width, height, seed, view, timeline, paths };
}

type Flow = ReturnType<typeof buildFlow>;
type AddCircle = (x: number, y: number, radius: number) => void;

function drawDrop(
  drop: Flow["paths"][number],
  time: number,
  pool: number,
  view: Viewport,
  add: AddCircle,
) {
  if (time < drop.launch || time >= drop.finish) return;
  const { dx, dy, start, target, bend, hit, flight } = drop;
  const approach = flight * 0.2;
  const remaining = Math.max(0, hit - time);
  const t = remaining / approach;
  const sample = remaining < approach ? hit - remaining * t * (2 - t) : time;
  const age = Math.max(0, Math.min(1, (sample - drop.launch) / flight));
  const u = age + age * age * (1 - age);
  const distance = start + (target - start) * u;
  const drift = bend * Math.sin(Math.PI * u);
  const x = dx * distance - dy * drift;
  const y = dy * distance + dx * drift;

  const amount = absorbed(drop, time);
  const gap = Math.hypot(x, y);
  const pull = Math.min(1, (drop.radius + view.bridge) / Math.max(gap, 0.001)) * amount;
  const radius = drop.radius * Math.sqrt(1 - amount);
  if (gap * (1 - pull) + radius + view.bridge <= pool) return;
  add(view.cx + x * (1 - pull), view.cy + y * (1 - pull), radius);
}

let cached: Flow | undefined;

export function converge(
  width: number,
  height: number,
  time: number,
  seed: number,
  add: AddCircle,
) {
  if (cached?.width !== width || cached.height !== height || cached.seed !== seed) {
    cached = buildFlow(width, height, seed);
  }
  const { view, timeline, paths } = cached;
  const pending = timeline.firstPending(time);
  const pool = timeline.poolAt(time, pending);
  if (pool > 0) {
    add(view.cx, view.cy, pool);
  }
  if (pool >= view.corner) return;

  // 슬롯마다 이전 방울이 도착하거나 다음 방울이 이동 중이다.
  const end = Math.min(paths.length, pending + dropSlots);
  for (let i = Math.max(0, pending - dropSlots); i < end; i++) {
    drawDrop(paths[i], time, pool, view, add);
  }
}
