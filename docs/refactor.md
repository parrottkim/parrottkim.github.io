# 아키텍처 리팩터링

비교 기준은 작업 직전 스냅샷이다. 렌더러와 Hero 디렉터리는 이미 있었다. 아래 트리는 이번 변경을 설명하는 실제 경로만 남겼다.

```text
이전                                 이후
.                                    .
├── .github/workflows/deploy.yml      ├── .github/workflows/deploy.yml
├── src/lib/                         ├── src/lib/
│   ├── bootstrap/                   │   ├── bootstrap/
│   │   └── preload.ts               │   │   ├── assets.ts
│   │                                │   │   └── preload.ts
│   ├── hero/landscape.ts            │   ├── hero/
│   │                                │   │   ├── landscape.ts
│   │                                │   │   └── model.ts
│   └── effects/                     │   └── effects/
│       ├── liquid-transition/       │       ├── liquid-transition/
│       │   ├── standalone-player.ts │       │   ├── page-renderer.ts
│       │   ├── standalone/          │       │   └── transition-state.ts
│       │   ├── page-renderer.ts      │       └── renderer/
│       │   └── transition-state.ts  │
│       └── renderer/                │
└── tests/                           └── tests/
    ├── legacy/                          ├── hero-resources.test.mjs
    ├── browser.mjs                      ├── scene-content.test.mjs
    └── optics.mjs                       ├── browser.mjs
                                         └── optics.mjs
```

## 확인한 문제와 삭제 근거

- 이전 About은 `cachedImage(src)`로 받은 노드를 `{@attach placePhoto(image)}`에서 직접 옮겼다. SSR과 재방문이 다른 DOM 경로를 탔다. 경력 날짜도 번역 항목의 순서와 별도 배열 인덱스에 묶여 있었다. 이제 Svelte가 `<img data-scene-image="static" {src} alt="" />`를 관리하고, 경력은 `{#each experience as { id, period } (id)}`로 렌더링하고 두 언어의 문구를 같은 `id`로 찾는다.
- 이전 Hero 핸들은 리소스마다 로딩 함수를 호출해야 했다. `leaseHero(compact)`는 장면의 사용 권한을 부여하고, 선택된 지형·하늘·링·양쪽 환경맵의 요청을 함께 시작한다. 이미 폐기된 장면에는 늦게 도착한 원본으로 인스턴스를 만들지 않는다.
- 기존 `transitioning`과 `showDestination`은 별도 writable이라 상태를 함께 변경해야 했다. 전환 단계 하나에서 두 값을 파생하도록 바꿨다.
- 독립 플레이어와 `standalone/`은 사이트 렌더러에서 호출하지 않았다. 별도 백엔드와 플레이어 API를 유지하는 대신 실제 사이트 전환 경로를 남겼다. `tests/legacy/`의 캡처·live background·persistent 코드는 이미 삭제된 어댑터만 검사했으므로 함께 제거했다. 공통 전환 광학과 라이선스는 남겼다.

## 호출과 수명

| 이전 호출 | 이후 호출과 책임 |
| --- | --- |
| `getPreload().interests`, `cachedImage(src)` | `interests`는 `bootstrap/assets.ts`에서 가져온다. `asset(path)`는 사용 시점에 경로를 해석한다. `preload.decodeImage(src, image?)`는 URL 단위 디코딩을 공유하며 DOM을 옮기지 않는다. |
| `const { terrain, surface } = preload.loadHero(compact)`에서 Promise 소비 | `const hero = preload.leaseHero(compact)` 후 `hero.terrain`·`hero.skybox`·`hero.surface` Promise를 사용한다. `hero.lighting(dark)`는 현재 테마의 HDR 원본을 읽고 실패한 요청을 재시도할 수 있다. 장면을 폐기할 때 `hero.release()`를 호출한다. |
| `createRing(invalidate, surfaceTexture)` | `createRing(invalidate, hero.surface)`에 이미 시작한 이미지 Promise를 전달한다. 링이 자기 텍스처를 만들고 해제한다. |
| `transitioning.set(...)`, `showDestination.set(...)` | `setTransitionPhase("source")`처럼 전환 단계를 기록한다. 메뉴는 파생된 `showDestination`을 읽는다. |
| 테마 스토어의 `{ dark, background }` | 테마 스토어의 `{ dark }`로 변경했다. 테마 스크립트는 첫 페인트 전에 DOM을 설정하고, GPU 재질은 별도로 색상을 계산한다. |

루트 레이아웃은 관심사 사진 전체의 선로딩을 유지한다. GPU용 정적 사진 래스터는 URL과 크기·배율·CSS 자르기 설정이 같을 때 재사용한다. 위치·잘림은 현재 DOM에서 측정한다. Hero의 GLB 파싱 결과와 HDR 원본은 레이아웃 캐시가 보관한다. 장면에 붙일 때 지형은 `createTerrain(source, anisotropy)`로, 하늘은 `source.clone()`으로 인스턴스를 만든다. 불변 지오메트리와 이미지 픽셀은 공유한다. 지형의 그림자용 재질은 분리하고, 텍스처는 이방성이나 래핑 등 설정을 바꿀 때만 복제한다. 장면이 소유한 재질·텍스처는 장면 종료 시 해제하고, 공유 원본은 캐시 폐기와 마지막 핸들 반환 뒤 해제한다.

## 렌더러와 UI

1. `LiquidTransition.svelte`는 `onNavigate`에서 이전 표시 타깃을 고정하고, 커밋 뒤 새 `data-scene`을 넘긴다. 장면이 준비되지 않으면 이전 프레임을 유지한다.
2. `page-renderer.ts`는 초기화 시도마다 캔버스와 백엔드·장면을 묶는다. 이전 시도의 늦은 콜백이 현재 출력을 바꾸지 않도록 소유권을 확인한다. WebGPU 실패 시 WebGL2로 재시도하고, WebGL 컨텍스트 손실 중에는 HTML을 표시한다.
3. `PageScene`이 배경·이미지·글자를 그린다. `RenderGraph`는 이전과 새 타깃을 합성한다. 고정 유리는 같은 프레임의 결과를 샘플링한다. `Continue`의 유리는 장면과 함께 움직인다. 세부 순서는 [렌더러 문서](renderer.md)를 참고한다.
4. 메뉴 선택 표시는 이동 요청에 즉시 반응한다. 펼침과 `aria-current`는 목적지 공개 시점에 맞춘다. 메뉴 너비 제한은 숨은 측정 요소 대신 CSS로 처리한다. 눌림 효과는 포인터와 키보드를 구분하고, 포커스 이탈이나 모션 감소 설정 변경에 대응한다.

## 남은 위험과 검사 범위

- WebGPU의 Home에는 WebGL2 입력 컨텍스트가 필요하다. 네이티브 DPR과 모바일 확장 영역은 GPU 타깃 메모리를 늘린다. iOS Safari의 실제 브라우저 바 동작은 Chromium 기하 검사로 대체할 수 없다.
- 정적 사진 재사용은 같은 URL의 픽셀이 바뀌지 않는다는 전제다. 동적 이미지나 리치 텍스트를 추가할 때는 무효화 정책과 GPU 텍스트 지원 범위를 따로 검토한다.
- CI는 Node.js 22에서 24로 올리고 `npm ci` → `npm run check` → `npm test` → `npm run build` 순으로 실행한다. `test:runtime`·`test:legacy`는 제거했다. 단위 테스트는 현재 장면, 리소스 수명, 전환 상태를 다룬다. Chromium 이동·복구 검사(`test:browser`)와 양쪽 GPU의 광학 비교(`test:optics`)는 별도 명령으로 남겼다.

## 마지막 개선: 로딩 완료 조건

이전에는 렌더러 단계별 8/25/100, 모델별 가중치와 지형 다운로드 34, 페이지와 장면의 10:90 비율을 합산했다. 현재 `preparePage()`는 폰트와 이미지 디코딩 Promise, 첫 화면 표시 Promise를 한 집합에 담는다. 각 작업이 정착할 때마다 `settled / requests.size`를 표시한다. 장면 준비는 별도로 계산하지 않는다. Hero 리소스 준비가 늦으면 첫 합성 Promise가 아직 끝나지 않는다. GPU 백엔드가 바뀌어도 첫 화면 표시 항목이 추가되지 않으므로 분모는 일정하다.

`+layout.svelte`가 종료 여부를 소유한다. `InitialLoader.svelte`는 표시할 숫자를 보간하고, 실제 준비 완료 뒤에만 100%까지 표시한 후 페이드아웃한다. 15초 타임아웃은 준비 완료를 선언하지 않고 화면 표시만 허용한다. Preload는 로딩 화면 상태를 조회하지 않고, Hero 인트로만 화면이 공개되었는지 읽는다.

디렉터리와 모듈 경계는 유지했다. 렌더러 초기화 시도, 단일 전환 단계, 공유 모델과 장면 재질, 정적 이미지 자르기 캐시, CPU와 GPU 사이의 128바이트 데이터 배치는 서로 다른 실제 수명 또는 실행 규약을 모델링하므로 통합하지 않았다. 사용하지 않는 전환 모드 라벨 목록을 제거했다. 전환 이름과 검증은 기존 시간 표의 키를 사용한다.

첫 GPU 합성은 현재 장면에서 사용하는 이미지와 폰트가 처리된 뒤에만 완료된다. 이미지나 폰트 오류도 다시 그리기를 요청하므로 실패한 파일을 무한히 기다리지 않는다. 지연된 About 사진을 차단했다가 풀어 이 순서를 브라우저에서 검사한다.

`paths.base`를 설정한 빌드에서는 기존 루트 절대 경로 링크로 인해 사전 렌더링이 실패했다. 메뉴, 다음 페이지, 메타데이터와 사이트맵은 이제 SvelteKit `resolve()`에 실제 라우트 ID를 전달한다. 이미지 경로는 `asset()`을 사용한다. 실제 경로에서 배포 접두사를 제거한 뒤 기존 언어와 전환 방향 로직을 적용한다.
