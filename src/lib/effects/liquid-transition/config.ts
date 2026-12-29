export type CollapseStyle = "circle" | "frame";
export type Backend = "Auto" | "WebGPU" | "WebGL2" | "HTML";

export interface TransitionSettings {
  mode?: TransitionMode;
  collapseStyle?: CollapseStyle;
  backend?: Backend;
  duration?: number;
}

// 밀리초 단위. 컴포넌트에 duration을 전달하면 해당 값이 우선합니다.
export const durations = {
  collapse: 1550,
  breakup: 1350,
  wipe: 1050,
  stack: 950,
  surge: 1200,
  converge: 3300,
  lens: 1100,
  rain: 1650,
  dissolve: 1450,
};

export type TransitionMode = keyof typeof durations;

// 내비게이션이 다음 페이지 상태로 바뀌는 시점 (전환 진행률 기준)
export const destinationReveal = { leavingHome: 0.7, normal: 0.08 };

// 진행률은 0에서 시작해 1에서 끝납니다.
export const easing = {
  // 역방향 렌즈의 초기 속도. 중간 지점에서 기존 이동 곡선에 합류합니다.
  lensReverseStart: 0.65,
  travel: (t: number) => t * t * (3 - 2 * t),
  ramp: (t: number) => t * t * t * (t * (t * 6 - 15) + 10),
  collapseSnap: 0.42,
};

export const radius = {
  // 화면 전체를 덮는 반경에 더할 여백과 수축 곡선
  paddingPx: 24,
  paddingRatio: 0.04,
  circleExponent: 1,
  frameExponent: 2,
  frameCorner: 0.5,
  stackCornerPx: 32,
};

// 전환 끝에 남는 콘텐츠 크기 (1이면 원래 크기)
export const scale = { circle: 1, frame: 0.94 };

export const droplets = {
  // 총 방울 수, 화면 짧은 변 대비 반경, 중심을 향하는 경로의 휘어짐
  converge: {
    // 전체 진행률 기준 합류 시작 시점과 구간별 방울 수
    phases: [
      { start: 0.11, count: 1 },
      { start: 0.25, count: 8 },
      { start: 0.42, count: 16 },
      { start: 0.59, count: 28 },
      { start: 0.76, count: 42 },
    ],
    minRadius: 0.025,
    maxRadius: 0.14,
    sizeExponent: 1.45, // 1보다 크면 작은 방울이 많아집니다.
    bend: 0.18,
    leadSize: [0.52, 0.8], // 첫 방울이 사용할 반경 범위 내 비율
    initialSize: 0.82, // 초반 방울이 사용할 반경 범위 내 최대 비율
    speed: 5.2, // 방울 이동 속도 (화면 대각선 절반 기준)
    acceleration: { start: 0.5, maxSpeed: 3.2 }, // 후반 유입 속도 배율
    absorb: 0.07, // 전체 시간 대비 흡수 구간 길이
  },
  // breakup은 행 × 열이 최대 16개입니다. 크기 배율은 1 이상이어야 화면을 덮습니다.
  breakup: { rows: 4, columns: 4, size: 1 },
  // rain과 dissolve는 목표 개수와 셀 간격 대비 반경입니다.
  minPitchPx: 24,
  rain: { count: 300, minRadius: 0.15, maxRadius: 0.44 },
  dissolve: { count: 350, radius: 0.72 }, // 최소 √2 / 2
  // surge의 보조 물방울은 항목당 한 개, 최대 15개입니다.
  surge: [
    { start: 0.03, x: 0.61, y: 0.24, size: 0.17 },
    { start: 0.12, x: 0.74, y: 0.58, size: 0.1 },
  ],
};

export const merge = {
  surge: 0.14,
  converge: 0.034,
  breakupStart: 0.052,
  breakupEnd: 0.008,
};

export const glass = {
  refraction: {
    index: 1.4,
    distance: 0.05,
    lens: 0.3, // 렌즈 왜곡 0~0.5
    lensMobile: 0.075,
  },
  dispersion: 7,
  reflection: { fresnel: 0.2, glare: 0.9 },
  roughness: 0.2, // 0~1, 높을수록 하이라이트가 넓고 약해집니다.
  thickness: { px: 20 },
};
