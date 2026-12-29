// 실제 백엔드에 같은 텍스처, 시드와 재생 위치를 전달하고 출력만 읽는다.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const output = process.env.SCREENSHOTS ?? "dist/optics";
await mkdir(output, { recursive: true });
const server = await createServer({
  configFile: false,
  server: { host: "127.0.0.1", port: 5197 },
});
await server.listen();
const browser = await chromium.launch({
  args: [
    ...(process.platform === "darwin" ? ["--use-angle=metal"] : []),
    "--enable-unsafe-webgpu",
    "--enable-unsafe-swiftshader",
  ],
});
try {
  for (const [width, height, dpr] of [
    [402, 714, 3],
    [1000, 720, 2],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      deviceScaleFactor: dpr,
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    await page.route("**/optics.html", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><style>body{margin:0}canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas>",
      }),
    );
    await page.goto(server.resolvedUrls.local[0] + "optics.html");
    await page.evaluate(async () => {
      const { webgpu } = await import("/src/lib/effects/renderer/backends/webgpu.ts");
      const { webgl } = await import("/src/lib/effects/renderer/backends/webgl.ts");
      const { calculateTransitionScene } =
        await import("/src/lib/effects/liquid-transition/motion/transition-scene.ts");
      const w = innerWidth,
        h = innerHeight,
        r = devicePixelRatio;
      const gpu = await webgpu(document.createElement("canvas"), (error) =>
        console.error(error),
        new AbortController().signal,
      );
      const gl = webgl(document.createElement("canvas"));
      const { GlyphAtlas } = await import("/src/lib/effects/renderer/scenes/text.ts");
      const empty = { atlas: new GlyphAtlas(), vertices: new Float32Array() };
      const params = (base, grid) => {
        const p = new Float32Array(32);
        p.set([w, h, 0, 0, ...base, 0, ...grid, 0, 0.9, 0.35, 0.2]);
        return p;
      };
      for (const backend of [gpu, gl]) {
        backend.resize(w * r, h * r);
        backend.scene(0, params([0.12, 0.18, 0.29], [0.9, 0.9, 1]), empty);
        backend.scene(1, params([0.8, 0.75, 0.58], [0.15, 0.15, 0.18]), empty);
      }
      window.renderFrame = ([name, mode, progress]) => {
        const backend = name === "webgpu" ? gpu : gl;
        document.body.replaceChildren(backend.canvas);
        const motion = calculateTransitionScene(w, h, mode, progress, { seed: 0.42 });
        backend.transition(0, 1, 2, motion, r);
        const controls = new Float32Array(32);
        controls.set([w, h, 0, 1]);
        backend.composite(2, controls);
      };
      window.dispose = () => {
        gpu.dispose();
        gl.dispose();
      };
    });
    for (const [mode, p] of [
      ["lens", 0.5],
      ["converge", 0.42],
      ["converge", 0.73],
    ]) {
      const images = [];
      for (const name of ["webgpu", "webgl"]) {
        await page.evaluate(
          (args) => window.renderFrame(args),
          [name, mode, p],
        );
        const image = await page.screenshot({
          path:
            output + "/" + width + "-" + mode + "-" + p + "-" + name + ".png",
        });
        images.push(image.toString("base64"));
      }
      const result = await page.evaluate(async (images) => {
        const [a, b] = await Promise.all(
          images.map(async (data) => {
            const image = await createImageBitmap(
              await (await fetch("data:image/png;base64," + data)).blob(),
            );
            const ctx = new OffscreenCanvas(
              image.width,
              image.height,
            ).getContext("2d");
            ctx.drawImage(image, 0, 0);
            return ctx.getImageData(0, 0, image.width, image.height).data;
          }),
        );
        let sum = 0,
          large = 0,
          bright = 0,
          dark = 0;
        for (let i = 0; i < a.length; i += 4) {
          let max = 0;
          for (let j = i; j < i + 3; j++) {
            const diff = Math.abs(a[j] - b[j]);
            sum += diff;
            max = Math.max(max, diff);
          }
          if (max > 8) large++;
          if (a[i] > 170) bright++;
          if (a[i] < 80) dark++;
        }
        const pixels = a.length / 4;
        return {
          mean: sum / (pixels * 3),
          outliers: large / pixels,
          bright: bright / pixels,
          dark: dark / pixels,
        };
      }, images);
      console.log(width, mode, p, result);
      assert.deepEqual(errors, []);
      assert.ok(
        result.bright > 0.01 && result.dark > 0.01,
        "both pages must be visible",
      );
      assert.ok(
        result.mean < 1 && result.outliers < 0.01,
        "backend pixel mismatch",
      );
    }
    await page.evaluate(() => window.dispose());
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
