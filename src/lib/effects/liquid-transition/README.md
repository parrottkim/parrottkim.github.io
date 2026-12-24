# LiquidTransition

SvelteKit의 페이지 이동을 감지해 현재 화면과 다음 화면의 캡처로 전환 효과를 그립니다.

## 파일 구조

- `index.ts`에서 컴포넌트와 공개 타입을 내보냅니다.
- `config.ts`에서 전환 시간과 물방울, 유리 효과를 조절합니다. `modes.ts`에는 모드 이름과 렌더러 목록이 있습니다.
- `navigation.ts`와 `capture.ts`는 페이지 이동과 화면 캡처를 처리합니다.
- `controller.ts`는 재생 시간과 렌더러 수명 주기를 관리합니다.
- `motion/`은 프레임별 위치와 반경을 계산합니다.
- `engine/`에는 렌더러, 셰이더, 공통 타입과 라이선스가 있습니다.
- Svelte 컴포넌트는 `src/lib/components/effects/LiquidTransition.svelte`에 있습니다.

## 사용 예시

`src/routes/+layout.svelte`에서 페이지 콘텐츠를 감쌉니다.

```svelte
<script lang="ts">
  import { LiquidTransition } from "#lib/effects/liquid-transition/index.ts";
  import type { Snippet } from "svelte";
  let { children }: { children: Snippet } = $props();
</script>

<LiquidTransition mode="converge">
  {@render children()}
</LiquidTransition>
```

## 속성

| 이름 | 기본값 | 동작 |
| --- | --- | --- |
| `mode` | `lens` | 아래 효과 중 하나를 선택합니다. |
| `collapseStyle` | `circle` | `frame`은 외곽부터 둥글게 닫히고, `circle`은 콘텐츠 배율을 유지한 채 원의 반지름만 줄입니다. |
| `duration` | 효과별 기본값 | 밀리초 단위입니다. 0 이하이거나 모션 감소 설정이 켜져 있으면 즉시 바뀝니다. |
| `backend` | `Auto` | WebGPU → WebGL2 → WebGL1 → CSS 순서로 시도합니다. 수동 선택 시 해당 단계부터 시작합니다. |
| `grid` | `false` | 고정된 48px 배경 격자를 표시합니다. |
| `background` | `#f2f3f4` | 캔버스와 CSS에서 해석할 수 있는 불투명한 색상입니다. |


## 전환 효과

| mode | 기본 시간 | 움직임 |
| --- | ---: | --- |
| `collapse` | 1,550ms | 다음 화면이 뒤에 고정되고 이전 화면을 담은 유리 방울이 처음부터 천천히 줄다가 후반에 가속하며 사라집니다. Circle과 Frame 모두 다시 펼쳐지지 않습니다. |
| `breakup` | 1,350ms | 왼쪽 위부터 유리가 작은 물방울로 나뉘어 사라집니다. 이전 화면은 유리 안에만 남습니다. |
| `wipe` | 1,050ms | 하나의 완만한 곡선이 왼쪽에서 오른쪽으로 이동하며 다음 화면을 드러냅니다. |
| `stack` | 950ms | 새 화면이 아래에서 올라오며 이전 화면이 최대 1.5% 축소됩니다. |
| `surge` | 1,200ms | 왼쪽 아래에서 솟는 유리 표면이 앞선 두 물방울과 합쳐지며 대각선으로 화면을 채웁니다. |
| `converge` | 3,300ms | 첫 방울이 중앙에 도착한 뒤 8개, 16개, 28개, 42개 순으로 합류합니다. 구간별 시작 시점과 개수는 `config.ts`의 `droplets.converge.phases`에서 조정합니다. 중앙 원은 방울이 흡수될 때만 커지고, 첫 방울 이후의 면적은 나머지 방울의 크기에 비례해 나눕니다. |
| `lens` | 1,100ms | 두 화면이 하나의 렌즈 아래에서 안쪽으로 휘며, 이전 화면이 왼쪽으로 밀리고 다음 화면이 오른쪽에서 들어옵니다. |
| `rain` | 1,650ms | 크기와 낙하 간격이 다른 원형 유리 방울이 바닥에 닿으면 빈틈을 채우며 합쳐집니다. 다음 화면이 아래에서 위로 차오릅니다. |
| `dissolve` | 1,450ms | 이전 화면의 맨 윗줄부터 원형 유리 방울이 작아져 사라지고 그 자리에서 다음 화면이 드러납니다. |

메뉴 순서는 `src/lib/navigation.ts`의 `navigationItems`에서 관리합니다. `ContinueLink`는 다음 항목으로 이동하고 마지막에서는 첫 항목으로 돌아갑니다. Hero(`/`) 진입은 `converge` 역방향, 이탈은 정방향입니다. 나머지 링크는 메뉴 순서를 따르며 상세 페이지는 가장 가까운 상위 메뉴에 속합니다. 같은 메뉴 안이나 목록 밖에서는 상위 경로로 돌아갈 때만 역방향입니다. Hero 이외의 브라우저 기록 이동은 뒤로·앞으로 방향을 우선합니다. CSS 렌더러는 캔버스 클리핑과 테두리로 굴절을 단순화합니다.

`converge`, `rain`, `dissolve`는 재생할 때마다 물방울 배치와 타이밍이 달라집니다. 같은 재생에서 진행률을 되돌리면 동일한 배치가 유지됩니다.

## 동작과 제약

모션 감소 설정이 켜져 있거나 콘텐츠가 뷰포트를 벗어나면 전환을 건너뜁니다. 외부 이미지와 폰트는 CORS와 CSP 설정에 따라 캡처에서 빠질 수 있습니다. 동영상과 iframe은 실제 화면과 다르게 보일 수 있습니다.

프로젝트 루트에서 Node.js 24로 `node --test tests/effects.test.mjs`를 실행해 전환 계산을 확인합니다.
