export type RenderSize = {
  width: number;
  height: number;
  dpr: number;
  extra: number; // 화면 위아래에 각각 추가한 CSS 픽셀
};

export function renderViewport(
  visible: number,
  large: number,
  inner: number,
  screen: number,
  extend: boolean,
) {
  const tallest = Math.max(visible, large, inner, screen);
  const extra = extend ? tallest - visible + 32 : 0;
  return { visible, extra, height: visible + 2 * extra };
}

export function extendedFov(base: number, visible: number, height: number) {
  return (360 / Math.PI) * Math.atan((Math.tan((base * Math.PI) / 360) * height) / visible);
}

function measureRenderViewport() {
  const visible = document.documentElement.clientHeight || window.innerHeight;
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:absolute;top:0;left:0;width:1px;height:100lvh;visibility:hidden;pointer-events:none";
  document.body.append(probe);
  const large = probe.offsetHeight || window.innerHeight;
  probe.remove();
  const { width, height } = window.screen;
  const screenHeight = innerWidth > innerHeight ? Math.min(width, height) : Math.max(width, height);
  return renderViewport(visible, large, innerHeight, screenHeight, true);
}

export type SceneElements = { content: HTMLElement; host: HTMLElement };

export function createSceneHost({ host, content }: SceneElements) {
  let extension: ReturnType<typeof measureRenderViewport> | undefined;
  let extensionWidth = 0;
  let scrollPosition = NaN;

  function sync() {
    if (!extension) return;
    // Safari가 문서 위쪽을 자르므로 확장 영역을 문서 안에 두고 스크롤로 맞춘다.
    const { extra } = extension;
    if (Math.abs(window.scrollY - extra) > 0.5) {
      window.scrollTo(0, extra);
    }
    if (scrollPosition === window.scrollY) return;
    scrollPosition = window.scrollY;
    host.style.transform = `translate3d(0, ${scrollPosition - extra}px, 0)`;
  }

  function reset() {
    if (!extension) return;
    extension = undefined;
    scrollPosition = NaN;
    content.parentNode?.insertBefore(host, content);
    document.body.style.removeProperty("--scene-overscan");
    delete host.dataset.extended;
    host.style.removeProperty("height");
    host.style.removeProperty("transform");
    window.scrollTo(0, 0);
  }

  function resize(extend: boolean) {
    if (!extend) {
      reset();
      return;
    }
    if (!extension || extensionWidth !== innerWidth) {
      extensionWidth = innerWidth;
      extension = measureRenderViewport();
      document.body.style.setProperty("--scene-overscan", `${extension.extra}px`);
      host.dataset.extended = "";
      document.body.prepend(host);
      scrollPosition = NaN;
      host.style.height = `${extension.height}px`;
      window.scrollTo(0, extension.extra);
    }
    sync();
  }

  return {
    sync,
    resize,
    get extra() {
      return extension?.extra ?? 0;
    },
    reset,
  };
}
