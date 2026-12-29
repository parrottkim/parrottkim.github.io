import { breakup } from "./breakup.ts";
import { converge } from "./converge.ts";
import {
  droplets,
  easing,
  merge as mergeStrength,
  radius as radiusConfig,
  scale as scales,
  glass as optics,
  durations,
  type TransitionMode,
  type CollapseStyle,
} from "../config.ts";
const smooth = (x: number) => {
  x = Math.max(0, Math.min(1, x));
  return easing.ramp(x);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ramp = (time: number, start: number, end: number) => smooth((time - start) / (end - start));

interface SceneOptions {
  collapseStyle?: CollapseStyle;
  reverse?: boolean;
  seed?: number;
  visibleHeight?: number;
}
export type Scene = ReturnType<typeof calculateTransitionScene>;

export function calculateTransitionScene(
  width: number,
  height: number,
  mode: TransitionMode,
  progress: number,
  {
    collapseStyle = "circle",
    reverse = false,
    seed = 0,
    visibleHeight = height,
  }: SceneOptions = {},
) {
  if (!Object.hasOwn(durations, mode)) {
    mode = "collapse";
  }
  progress = Math.max(0, Math.min(1, progress));

  // 렌즈는 이동 방향만 바꾸고 나머지 효과는 재생 순서도 뒤집는다.
  const rewind = reverse && mode !== "lens";
  if (rewind) progress = 1 - progress;
  const isSheet = mode === "stack" || mode === "wipe";
  const showIncoming =
    isSheet || mode === "surge" || mode === "converge" || mode === "lens" || mode === "rain";
  const reveal = showIncoming !== rewind;

  const travel = easing.travel(progress);
  const motion: [number, number, number, number] = [0, progress, width / height, travel];
  const shortSide = Math.min(width, height);
  const offsets: number[] = [];
  const circles: number[] = [];
  const blobs: { x: number; y: number; r: number }[] = [];

  function addCircle(x: number, y: number, r: number) {
    circles.push(x / height, (height - y) / height, r / height, 0);
    blobs.push({ x, y, r });
  }

  let merge = 0.001;
  let scale = 1;

  switch (mode) {
    case "collapse": {
      const close = mix(
        progress + progress * progress * (1 - progress),
        ramp(progress, 0.42, 1),
        easing.collapseSnap,
      );
      const remaining = Math.max(0, 1 - close);
      let radius;
      if (collapseStyle === "frame") {
        const side =
          remaining ** radiusConfig.frameExponent * (1 + 0.12 * (1 - ramp(progress, 0, 0.3)));
        const corner = radiusConfig.frameCorner * shortSide * close * remaining;
        radius = (shortSide * side) / 2 + corner;
        motion[0] = 7;
        motion[1] = side;
        motion[3] = corner / height;
        merge = 0.000001;
        scale = mix(1, scales.frame, close);
      } else {
        const padding = Math.min(radiusConfig.paddingPx, shortSide * radiusConfig.paddingRatio);
        radius =
          (Math.hypot(width, height) / 2 + padding) * remaining ** radiusConfig.circleExponent;
        // 원본 픽셀 위에서 조리개를 닫아 글자 위치를 유지한다.
        scale = mix(1, scales.circle, close);
      }
      if (radius > 0.5) {
        addCircle(width / 2, height / 2, radius);
        // 네 번째 성분은 격자가 아닌 이전 페이지의 글자만 확대·축소한다.
        circles[3] = scale;
        offsets.push(0, 0);
      }
      break;
    }

    case "converge": {
      merge = (mergeStrength.converge * shortSide) / height;
      converge(width, height, progress, seed, (x, y, r) => {
        addCircle(x, y, r);
        offsets.push(0, 0);
      });
      break;
    }

    case "rain":
    case "dissolve": {
      const pitch = Math.max(
        droplets.minPitchPx,
        Math.sqrt((width * height) / Math.max(1, droplets[mode].count)),
      );
      motion[0] = mode === "rain" ? 4 : 5;
      motion[3] = pitch / height;
      merge = 0.000001;
      // 반지름이 0인 앵커의 x 성분을 재생 시드로 사용한다.
      addCircle(width / 2, height / 2, 0);
      circles[0] = seed;
      offsets.push(0, 0);
      break;
    }

    case "lens": {
      // 렌즈가 뷰포트 전체를 덮도록 가장자리를 화면 밖에 둔다.
      motion[0] = 6;
      // 초기 속도 보정을 중간 지점에서 기울기가 연속되도록 0으로 줄인다.
      const lead = easing.lensReverseStart * progress * Math.max(0, 1 - 2 * progress) ** 2;
      motion[1] = reverse ? -(travel + lead) : travel;
      // 가로 방향 모바일 크기를 판단할 때 도구 모음의 여유 영역을 제외한다.
      const strength =
        Math.min(width, visibleHeight) <= 520
          ? optics.refraction.lensMobile
          : optics.refraction.lens;
      motion[3] = Math.min(0.5, Math.max(0, strength)) * smooth(1 - Math.abs(2 * progress - 1));
      addCircle(width / 2, height / 2, Math.hypot(width, height) / 2 + 0.25 * shortSide);
      offsets.push(0, 0);
      break;
    }

    case "surge": {
      // 대각선으로 이동하는 물결이 앞선 두 물방울을 합친다.
      // 세 물방울은 같은 페이지를 샘플링하므로 글자 위치가 유지된다.
      const x = width * mix(-0.035, 0.5, travel);
      const y = height * mix(1.02, 0.5, travel);
      const radius =
        (Math.hypot(width, height) / 2 + 0.08 * shortSide) * ramp(progress, 0.02, 0.98);
      merge = ((mergeStrength.surge * shortSide) / height) * ramp(progress, 0.04, 0.4);
      if (radius > 0.5) {
        addCircle(x, y, radius);
        offsets.push(0, 0);
      }
      for (const { start, x: endX, y: endY, size } of droplets.surge) {
        if (blobs.length >= 16) break;
        const u = ramp(progress, start, 0.7);
        const cx = width * mix(0.025, endX, u);
        const cy = height * mix(0.955, endY, u);
        const r = size * shortSide * ramp(progress, start, 0.48);
        if (r <= 0.5 || radius >= Math.hypot(cx - x, cy - y) + r + merge * height) continue;
        addCircle(cx, cy, r);
        offsets.push(0, 0);
      }
      break;
    }

    case "breakup": {
      merge =
        (shortSide / height) * mix(mergeStrength.breakupStart, mergeStrength.breakupEnd, travel);
      breakup(width, height, progress, (x, y, radius, dx, dy) => {
        addCircle(x, y, radius);
        offsets.push(dx / height, -dy / height);
      });
      break;
    }

    case "stack":
    case "wipe": {
      addCircle(width / 2, height / 2, 0);
      merge = 0.000001;
      if (mode === "stack") {
        const overscan = Math.min(32, shortSide * 0.05);
        const top = height * (1 - travel) - overscan * ramp(travel, 0.84, 1);
        const corner =
          Math.min(radiusConfig.stackCornerPx, shortSide * 0.055) * Math.sin(Math.PI * travel);
        motion[0] = 1;
        motion[1] = 1 - top / height;
        motion[3] = corner / height;
        offsets.push(0, travel - 1);
      } else {
        motion[0] = 2;
        offsets.push(0, 0);
      }
      break;
    }
  }

  const shadow =
    mode === "breakup"
      ? 1 - ramp(progress, 0.6, 0.95)
      : ramp(progress, 0, 0.12) * (1 - ramp(progress, isSheet ? 0.88 : 0.8, 1));
  const count = blobs.length;
  while (circles.length < 64) {
    circles.push(0);
  }
  return {
    mode,
    motion,
    reveal,
    offsets,
    circles,
    count,
    merge: Math.max(0.000001, merge),
    blobs,
    shadow,
  };
}
