# Portfolio

SvelteKit으로 만든 한국어·영어 포트폴리오입니다. Node.js 24에서 다음 명령으로 실행합니다.

```sh
npm ci
npm run dev
```

## 수정할 곳

| 바꾸려는 내용 | 파일 |
| --- | --- |
| 페이지 제목, 본문, 검색·공유 설명 | [한국어](src/lib/data/ko.json) · [영어](src/lib/data/en.json) |
| 메뉴 순서와 Continue 이동 순서 | [navigation.ts](src/lib/navigation.ts) |
| 페이지 구성 | [About](src/routes/%5B%5Blang=locale%5D%5D/about/+page.svelte) · [Works](src/routes/%5B%5Blang=locale%5D%5D/works/+page.svelte) · [Contact](src/routes/%5B%5Blang=locale%5D%5D/contact/+page.svelte) |
| 본문 정렬과 헤더 좌우 여백 | [app.css](src/routes/app.css)의 `.page-section`과 `--content-gutter` |
| 홈 구성과 3D 배경 | [홈 페이지](src/routes/%5B%5Blang=locale%5D%5D/+page.svelte) · [landscape.ts](src/lib/hero/landscape.ts) |
| Hero 카메라 이동 시간과 기본 화각 | [landscape.ts](src/lib/hero/landscape.ts)의 `introDuration`과 `baseFov` |
| Hero 링 굴절과 하늘 조명 | [ring.ts](src/lib/hero/ring.ts) · [sky.ts](src/lib/hero/sky.ts) |
| 글꼴, 색상, 여백, 내비게이션 높이 | [app.css](src/routes/app.css) |
| 헤더와 테마 버튼 | [Header.svelte](src/lib/components/Header.svelte) · [첫 화면 테마](src/app.html) |
| 로딩 화면과 진행률, Hero 모델과 HDRI | [InitialLoader.svelte](src/lib/bootstrap/InitialLoader.svelte) · [preload.ts](src/lib/bootstrap/preload.ts) |
| 이미지 재사용과 메모리 해제 | [bootstrap/preload.ts](src/lib/bootstrap/preload.ts) |
| 이미지 자르기와 GPU 배치 | [renderer/scenes/images.ts](src/lib/effects/renderer/scenes/images.ts) |
| 스크롤과 페이지 이동 | [LiquidTransition.svelte](src/lib/effects/liquid-transition/LiquidTransition.svelte) |
| 메뉴 선택 표시와 접힘 | [Navigation.svelte](src/lib/components/Navigation.svelte) · [스프링 설정](src/lib/effects/ui/spring-motion.ts) |
| 버튼 눌림과 복원 | [press.ts](src/lib/effects/ui/press.ts) |
| 유리 표면의 굴절과 반사 | [liquid-glass.ts](src/lib/effects/renderer/materials/liquid-glass.ts) |
| 페이지 전환 시간과 메뉴 변경 시점 | [config.ts](src/lib/effects/liquid-transition/config.ts)의 `durations`와 `destinationReveal` |

문구는 두 언어 파일의 같은 키를 수정합니다. 예를 들어 Works 화면은 `pages.works.heading`과 `pages.works.body`를 사용합니다. 브라우저 탭에는 `title`, 검색과 공유에는 `description`을 사용합니다.

공통 페이지에 이미지나 복잡한 마크업을 추가할 때는 [렌더러의 HTML 처리 범위](docs/renderer.md)도 확인하세요. 현재 GPU 텍스트는 요소 하나에 텍스트 노드 하나를 지원합니다.

## 리소스 추가

About 사진은 `static/images/interests/`에 넣습니다. 한국어와 영어 JSON의 `pages.about.interests.items` 배열에 `interest`, `description`, `image`를 추가합니다. `image`에는 `images/interests/music.jpg`처럼 `static/` 기준 경로를 적습니다. 페이지와 사전 로더가 이 배열을 함께 사용합니다.

루트 레이아웃의 캐시는 첫 화면 리소스와 함께 관심사 사진 전체를 미리 불러옵니다. About은 일반 Svelte `img`를 사용하며, 렌더러는 정적 이미지의 래스터를 재사용합니다. 홈 렌더러는 링, 기기에 맞는 지형 한 개, 하늘 모델, 두 조명을 준비합니다. GLB와 HDR의 파싱 결과는 유지하고 정점 데이터와 이미지 원본을 공유합니다. 렌더러가 수정하거나 해제할 객체는 렌더러별로 분리합니다. 로고와 링은 [같은 SVG](src/lib/assets/liquid-ring.svg)를 사용합니다.

초기 진행률은 폰트 준비와 중복을 제거한 이미지 디코딩 작업 중 성공하거나 실패한 작업의 비율입니다. 다운로드 바이트나 남은 시간의 비율은 아닙니다. 레이아웃은 GPU 첫 합성 또는 HTML 폴백이 확정될 때까지 표시값을 99% 이하로 제한합니다. 리소스 처리와 첫 화면 준비가 모두 끝나야 100%를 표시합니다. 선택 리소스가 실패하면 경고를 남기고, 15초가 지나면 완료로 처리하지 않고 준비된 내용만 먼저 표시합니다.

## 검사와 배포

- `npm run format`으로 소스 코드를 정리합니다. `npm run format:check`는 파일을 변경하지 않고 형식을 검사합니다.
- `npm run check`로 Svelte와 TypeScript를 검사합니다.
- `npm test`로 현재 구현의 단위 테스트를 실행합니다.
- `npm run build`로 정적 사이트를 생성하고 `npm run preview`로 확인합니다.
- Chromium을 설치한 환경에서는 빌드 후 `npm run test:browser`로 페이지 이동과 GPU 복구를 검사합니다. `npm run test:optics`는 고정된 전환 진행도에서 WebGPU와 WebGL2 결과를 비교합니다. `STRESS_CYCLES=5 npm run test:browser`는 백엔드마다 페이지를 25회 더 이동하며 캔버스와 텍스처 개수를 비교합니다.

GitHub Pages는 `main` 브랜치에 푸시하면 자동 배포됩니다. CI는 Node.js 24에서 타입 검사와 단위 테스트를 거친 뒤 정적 사이트를 빌드합니다. `static/`에는 배포할 에셋을, `originals/hdri/`에는 보관용 4K 조명 원본을 둡니다. `build/`, `.svelte-kit/`, `dist/`는 생성 결과입니다.

리팩터링 범위와 설계 결정은 [리팩터링 기록](docs/refactor.md)을 참고하세요.
