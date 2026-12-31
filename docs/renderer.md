# 포트폴리오 렌더링

SvelteKit이 페이지의 HTML을 먼저 출력하고 렌더러가 같은 위치에 이미지와 글자를 그린다. GPU가 첫 프레임을 그리면 원본 이미지와 글자의 채우기를 투명하게 만든다. GPU를 사용할 수 없으면 원래 HTML이 그대로 보인다.

| 속성 | 붙이는 곳 | 동작 |
| --- | --- | --- |
| `data-scene` | 페이지를 감싸는 요소 하나 | 전환할 장면의 범위를 정한다. |
| `data-ring` | 홈의 링 자리 | 설산 배경과 링을 그린다. 다른 페이지는 격자가 기본이다. |
| `data-scene-image` (`"static"`으로 정적 사진 표시) | `img` | 이미지의 표시 크기, 잘림, 둥근 모서리를 반영해 글자 아래에 그린다. |
| `data-scene-text` | 텍스트 노드 하나를 담은 요소 | 글자 위치를 측정해 유리 굴절과 페이지 전환에 포함한다. |

`PageScene`은 정적 이미지 캔버스를 페이지 이동 중에는 재사용하고, 렌더러가 폐기될 때 캐시 참조를 비운다. 사진 세 장을 두 화면 크기로 보관할 수 있도록 최근 사용 순으로 최대 6개를 유지한다. 전체 픽셀 데이터는 RGBA 4바이트 기준 144 MiB로 제한한다. 이 값은 브라우저나 GPU의 실제 메모리 사용량이 아니다. GPU 텍스처는 백엔드가 별도로 해제한다.

About은 일반 `img`를 유지한다. URL과 크기·배율·CSS 자르기 설정이 같은 정적 이미지 래스터는 재사용하고, 표시 위치와 잘림은 장면의 DOM에서 다시 읽는다. 사진의 둥근 모서리는 이미지 자체의 CSS에서 읽는다. 부모 카드의 모서리를 쓰려면 이미지에도 `border-radius: inherit`을 지정한다. 스크롤할 때는 이미지와 글자의 정점을 재사용하고 스크롤 거리만 셰이더에 전달한다.

## 수정 위치

| 대상 | 파일 | 역할 |
| --- | --- | --- |
| HTML과 캔버스 | `liquid-transition/LiquidTransition.svelte` | SvelteKit 이동, 완료와 취소, 대체 화면 |
| 애니메이션 | `liquid-transition/config.ts`, `direction.ts`, `motion/` | 전환 설정, 방향, 모션 계산 |
| 프레임 실행 | `liquid-transition/page-renderer.ts` | 첫 화면 표시 신호, 장면 갱신, 디바이스 복구 |
| 전환 광학 | `liquid-transition/engine/` | 페이지를 전환할 때의 굴절과 합성 |
| 유리 재질 | `renderer/materials/liquid-glass.ts` | 로고, 테마 버튼, 내비게이션, Continue에 쓰는 광학 계산 |
| 배경과 색상 | `renderer/materials/` | `surface.ts`는 배경 샘플링, `params.ts`는 DOM 좌표와 색상, `theme.ts`는 테마 전환 |
| 3D 장면, 이미지, 텍스트 | `renderer/scenes/` | 장면 캐시와 이미지·글리프 배치 |
| 렌더링 순서 | `renderer/graph.ts` | 이전 장면 보존, 타깃 할당과 해제 |
| 브라우저 크기 | `renderer/viewport.ts` | 캔버스 배치와 [모바일 뷰포트 확장](viewport-extension.md) |
| GPU | `renderer/backends/` | 공통 타입, Three.js 초기화, WebGL2와 WebGPU |
| 프레임과 셰이더 | `frame.ts`, `glsl.ts` | 프레임 큐와 셰이더 문법 변환 |

경로는 `src/lib/effects/` 기준이다. 사이트의 전환은 `page-renderer.ts`가 실행하며, `engine/`은 전환 광학을 계산한다.

## 프레임 순서와 소유권

`page-renderer.ts`에서 한 프레임의 크기를 정하면 이미지, 글자, 유리 표면이 같은 `RenderSize`를 사용한다. `width`와 `height`는 확장된 캔버스의 CSS 픽셀 크기이고, `extra`는 위와 아래에 각각 더한 높이다. 화면에서 보이는 높이는 `height - 2 * extra`다. 스크롤 이동량은 `page-scene.ts`에서 CSS 픽셀로 구하고 `params.ts`에서 GPU 좌표로 변환한다.

| 단계 | 입력 | 출력 |
| --- | --- | --- |
| Update | 라우트 커밋, CSS 크기, DPR, 시간, 입력, 테마 | 레이아웃과 카메라, 전환 진행도 |
| Scene | 그리드 또는 Home, 버튼 위치, 글리프 아틀라스와 정점 | next |
| Transition | previous, next, 기존 motion/transition-scene.ts의 모션 | mixed |
| Glass와 Composite | mixed 또는 현재 장면, 고정 컨트롤의 영역 | 출력 캔버스 |

1. SvelteKit의 onNavigate에서 직전 표시 텍스처를 previous로 고정한다. 재이동이면 직전 mixed도 그대로 사용할 수 있다. 나머지 두 슬롯에만 쓴다. 이전 Svelte 트리를 보관하지 않는다.
2. 커밋 뒤 PageScene가 새 루트를 활성화한다. Home 모델이나 링이 준비되지 않았으면 직전 장면을 표시한다. 준비된 프레임부터 전환 시간을 누적한다. 뒤로 가기 방향과 Home의 converge 규칙은 기존 direction.ts가 결정한다.
3. 고정 렌즈는 전환 결과를 같은 프레임에 샘플링한다. 전체 화면 중간 복사를 피하려고 Glass와 Composite를 한 드로우로 합쳤다. Continue 렌즈는 장면 안에서 먼저 그리므로 전환과 함께 움직인다. 상단 컨트롤과 내비게이션의 글자, 아이콘, 선택 인디케이터는 HTML이다.
4. 전환이 끝나면 next가 표시 타깃이 된다. 리사이즈 중에는 전환을 종료하고 현재 라우트를 새 치수로 다시 그린다. 모션 감소 설정은 전환과 카메라 이동을 생략한다.
5. 세 슬롯은 지연 할당한다. 화면 크기가 바뀌면 할당한 슬롯을 해제한다. 전환용 광학 패스는 rgba16float 작업 텍스처를 사용한다. 반정밀도 렌더 타깃을 지원하지 않는 WebGL2 환경에서는 RGBA8을 사용한다. Home 모델과 HDR 조명, 글리프, 파이프라인, 정점 버퍼는 레이아웃 수명 동안 재사용한다. 라우트 이탈 직후 Home 메모리가 반환되지는 않는다.
6. 앱의 프레임 콜백은 frame.ts를 공유한다. 유휴 시에는 DPR만 검사한다. 숨겨진 문서에서는 제출을 중단하고 복귀할 때 시계를 재설정한다. WebGPU 오류 시 WebGL2로 재시도한다. WebGL 컨텍스트 손실 시 HTML을 표시하고 복원 이벤트에서 재생성한다. 초기화 자체가 실패해도 링크를 계속 사용할 수 있다.

## 텍스트

브라우저의 CSS 레이아웃과 Range가 실제 줄, 정렬, 자간 및 행 위치를 결정한다. Intl.Segmenter로 단어와 그래핌을 구분한다. 한글과 줄을 넘는 단어는 그래핌 위치를 읽고, 영문 단어는 리가처와 커닝을 위해 함께 조판한다. 글꼴과 굵기, 방향, 자간, DPR을 키로 사용한다. 브라우저가 폰트 대체와 셰이핑을 수행하고 Canvas 2D fillText가 캐시에 없는 작은 마스크를 생성한다. GPU는 정점 버퍼와 아틀라스로 본문을 한 번에 그린다. 폰트 로드 완료 시 캐시를 무효화한다. 2048×2048 아틀라스가 차면 초기화하고 한 번 재시도한다. 현재 지원 언어는 한국어와 영어다. 독립적인 폰트 엔진이나 임의의 리치 텍스트 레이아웃은 지원하지 않는다.

## 호환성과 제약

- liquid-gl 3의 공개 API는 자체 스냅샷과 렌더러를 관리한다. 앱 소유 GPUTexture 또는 WebGLRenderTarget을 같은 디바이스에서 직접 바인딩하는 API가 없어 별도 굴절·색분산·반사 셰이더를 사용한다. 기존 렌즈와 광학적으로 동일하지 않다.
- WebGL2에서는 Home과 전환이 같은 Three.js 렌더러를 쓴다. WebGPU에서는 Home의 GLSL ShaderMaterial, onBeforeCompile, PMREM 및 framebuffer 연산을 위해 비표시 WebGL2 입력 컨텍스트 하나를 첫 Home 방문 때 만든다. 변경된 풍경만 copyExternalImageToTexture로 전달한다. WebGPU 전용 기기에서 Home까지 지원하고 이 복사를 없애려면 지형, 하늘, 조명과 링을 WGSL 또는 TSL로 이식해야 한다.
- 출력, Home, 장면·전환 타깃과 Glass는 CSS 뷰포트 크기에 window.devicePixelRatio를 곱한 후 반올림한 픽셀 크기를 공유한다. 글리프 마스크도 같은 DPR로 생성한다. 2048×2048은 아틀라스 저장 공간이며 화면 크기 상한이 아니다. 기기의 텍스처 또는 드로잉 버퍼 한계를 넘으면 렌더러 복구 경로로 전환한다. DPR 1.5에서 3으로 바뀌면 화면 크기 타깃당 픽셀 수와 메모리가 4배가 된다. CSS와 GPU의 글꼴 힌팅 및 소수점 반올림은 다를 수 있다.

## 재현

Node 24에서 npm run check, npm test, npm run build 순으로 실행한다. npm test는 현재 구현의 단위 테스트를 실행한다. Chromium을 설치한 뒤 npm run test:browser를 실행하면 Vite preview를 열어 검사하고 .svelte-kit/screenshots에 결과를 쓴다. 외부 폰트는 기본적으로 제외한다. 실제 CDN을 사용할 때는 LIVE_FONTS=1을 지정한다. WebGPU가 없는 환경에서는 WebGPU 검사가 실패하도록 했다.
