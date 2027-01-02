import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { preview } from "vite";
// Opt in with STRESS_CYCLES=20 npm run test:browser (five route changes per cycle).
const stressCycles = Number(process.env.STRESS_CYCLES ?? 0);
assert.ok(Number.isSafeInteger(stressCycles) && stressCycles >= 0, "Invalid STRESS_CYCLES");
const server = process.env.BASE_URL
  ? undefined
  : await preview({ preview: { host: "127.0.0.1", port: 4173 } });
const baseURL = process.env.BASE_URL ?? server.resolvedUrls.local[0];
const output = process.env.SCREENSHOTS ?? ".svelte-kit/screenshots";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  args: [
    ...(process.platform === "darwin" ? ["--use-angle=metal"] : []),
    "--enable-unsafe-webgpu",
    "--enable-unsafe-swiftshader",
  ],
});
async function monitorTransfers(page, onTransfer = () => {}) {
  const session = await page.context().newCDPSession(page);
  const responses = new Map();
  const cached = new Set();
  session.on("Network.requestServedFromCache", ({ requestId }) => cached.add(requestId));
  session.on("Network.responseReceived", ({ requestId, response }) => {
    if (
      !response.fromDiskCache &&
      !response.fromServiceWorker &&
      !response.fromPrefetchCache &&
      response.status >= 200 &&
      response.status < 300
    )
      responses.set(requestId, response.url);
  });
  // Count wire body bytes, not resource lookups or 304 response headers.
  session.on("Network.dataReceived", ({ requestId, encodedDataLength }) => {
    const url = responses.get(requestId);
    if (!url || cached.has(requestId) || encodedDataLength <= 0) return;
    responses.delete(requestId);
    onTransfer(url);
  });
  function clear({ requestId }) {
    responses.delete(requestId);
    cached.delete(requestId);
  }
  session.on("Network.loadingFinished", clear);
  session.on("Network.loadingFailed", clear);
  await session.send("Network.enable");
  if (!process.env.LIVE_FONTS)
    await session.send("Network.setBlockedURLs", {
      urls: [
        "https://cdn.jsdelivr.net/*",
        "https://fonts.googleapis.com/*",
        "https://fonts.gstatic.com/*",
      ],
    });
}
const interestPath = (url) => new URL(url).pathname.includes("/images/interests/");

function recordBrowserWork(trackProgress = false) {
  const probes = (window.probes = { decode: {}, raster: {}, rasterBytes: {}, failures: [] });
  if (trackProgress) {
    probes.progress = [];
    probes.ringIntro = false;
    probes.revealingIntro = false;
    new MutationObserver((records) => {
      for (const { target } of records) {
        if (target.matches("#initial-loader[data-ring-intro]")) {
          probes.ringIntro = true;
          probes.revealingIntro ||= target.hasAttribute("data-revealing");
        }
        if (target.matches('[role="progressbar"]')) {
          const value = Number(target.getAttribute("aria-valuenow"));
          probes.progress.push(value);
          if (value === 100) {
            const logo = target.querySelector(".logo");
            probes.handoff ??= {
              ready: !!document.querySelector(".content[data-painted][data-ring-ready]"),
              marked: !!target.closest("#initial-loader[data-ring-intro]"),
              hidden:
                !logo || !logo.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
            };
          }
        }
      }
    }).observe(document, {
      subtree: true,
      attributes: true,
      attributeFilter: ["aria-valuenow", "data-ring-intro", "data-revealing"],
    });
  }
  function count(bucket, image) {
    const source = image.currentSrc || image.src;
    if (!source || !new URL(source).pathname.includes("/images/interests/")) return;
    probes[bucket][source] = (probes[bucket][source] ?? 0) + 1;
  }
  const decode = HTMLImageElement.prototype.decode;
  HTMLImageElement.prototype.decode = function () {
    count("decode", this);
    return decode.call(this);
  };
  const drawImage = CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage = function (image, ...args) {
    if (image instanceof HTMLImageElement) {
      count("raster", image);
      const src = image.currentSrc;
      if (src && new URL(src).pathname.includes("/images/interests/")) {
        const { width, height } = this.canvas;
        (probes.rasterBytes[src] ??= []).push(width * height * 4);
      }
    }
    return drawImage.call(this, image, ...args);
  };

  const active = new Map();
  const add = EventTarget.prototype.addEventListener;
  const remove = EventTarget.prototype.removeEventListener;
  function scoped(target) {
    return target === window || target === document || target instanceof MediaQueryList;
  }
  function capture(options) {
    return typeof options === "boolean" ? options : !!options?.capture;
  }
  function matches(entry, type, listener, options) {
    return entry.type === type && entry.listener === listener && entry.capture === capture(options);
  }
  EventTarget.prototype.addEventListener = function (type, listener, options) {
    const result = add.call(this, type, listener, options);
    if (!listener || !scoped(this) || options?.once || options?.signal?.aborted) return result;
    const entries = active.get(this) ?? [];
    if (
      !entries.some((entry) => !entry.signal?.aborted && matches(entry, type, listener, options))
    ) {
      entries.push({ type, listener, capture: capture(options), signal: options?.signal });
      active.set(this, entries);
    }
    return result;
  };
  EventTarget.prototype.removeEventListener = function (type, listener, options) {
    const result = remove.call(this, type, listener, options);
    const entries = active.get(this);
    if (entries)
      active.set(
        this,
        entries.filter((entry) => !matches(entry, type, listener, options)),
      );
    return result;
  };
  probes.listeners = () => {
    const counts = {};
    for (const [target, entries] of active) {
      const scope = target === window ? "window" : target === document ? "document" : target.media;
      for (const { type, signal } of entries) {
        if (signal?.aborted) continue;
        const key = scope + ":" + type;
        counts[key] = (counts[key] ?? 0) + 1;
      }
    }
    return counts;
  };
}

function recordTextures() {
  const live = { webgl: 0, webgpu: 0 };
  const glTextures = new WeakSet();
  const gpuTextures = new WeakMap();
  const gl = WebGL2RenderingContext.prototype;
  const createGL = gl.createTexture;
  const deleteGL = gl.deleteTexture;
  gl.createTexture = function () {
    const texture = createGL.call(this);
    if (texture) {
      glTextures.add(texture);
      live.webgl++;
    }
    return texture;
  };
  gl.deleteTexture = function (texture) {
    deleteGL.call(this, texture);
    if (glTextures.delete(texture)) live.webgl--;
  };
  if (typeof GPUDevice !== "undefined") {
    const devices = new WeakMap();
    const createGPU = GPUDevice.prototype.createTexture;
    const destroyTexture = GPUTexture.prototype.destroy;
    const destroyDevice = GPUDevice.prototype.destroy;
    GPUDevice.prototype.createTexture = function (descriptor) {
      const texture = createGPU.call(this, descriptor);
      const device = devices.get(this) ?? { count: 0, destroyed: false };
      devices.set(this, device);
      gpuTextures.set(texture, device);
      if (!device.destroyed) {
        device.count++;
        live.webgpu++;
      }
      return texture;
    };
    GPUTexture.prototype.destroy = function () {
      destroyTexture.call(this);
      const device = gpuTextures.get(this);
      if (gpuTextures.delete(this) && !device.destroyed) {
        device.count--;
        live.webgpu--;
      }
    };
    GPUDevice.prototype.destroy = function () {
      destroyDevice.call(this);
      const device = devices.get(this);
      if (device && !device.destroyed) {
        live.webgpu -= device.count;
        device.destroyed = true;
      }
    };
  }
  // Explicit texture lifetime only; no JS heap, implicit release, or driver memory measurement.
  window.textureCounts = () => ({ ...live });
}

try {
  const ssr = await browser.newPage({ baseURL, javaScriptEnabled: false, locale: "ko-KR" });
  await monitorTransfers(ssr);
  await ssr.goto("/en/about");
  assert.equal(await ssr.title(), "About | Hyunjin Kim");
  assert.equal(await ssr.locator("#initial-loader").isVisible(), false);
  assert.equal(await ssr.locator("[data-painted], canvas").count(), 0);
  const ssrImages = ssr.locator("img[data-scene-image]");
  assert.equal(await ssrImages.count(), 3);
  assert.ok(
    await ssrImages.evaluateAll((images) =>
      images.every(
        (img) => img.complete && img.naturalWidth > 0 && getComputedStyle(img).opacity === "1",
      ),
    ),
  );
  await ssr.locator('nav a[href$="/works"]').click();
  await ssr.waitForURL("**/en/works");
  assert.equal(await ssr.locator("h1").innerText(), "Works");
  // Some static hosts serve the same HTML at both /about and /about/.
  for (const path of ["/about", "/ko/about", "/en/about"]) {
    await ssr.route(path + "/", (route) =>
      route.continue({ url: new URL(path, baseURL).href }),
    );
    await ssr.goto(path + "/");
    await ssr.reload();
    assert.equal(await ssrImages.count(), 3);
    assert.ok(
      await ssrImages.evaluateAll((images) => images.every((img) => img.naturalWidth > 0)),
      path + "/",
    );
  }
  await ssr.close();

  // A downloaded JPEG can be complete before its pixels are ready for drawImage.
  const reload = await browser.newPage({ baseURL, reducedMotion: "reduce" });
  await monitorTransfers(reload);
  await reload.addInitScript(() => {
    const decode = HTMLImageElement.prototype.decode;
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    const gate = Promise.withResolvers();
    window.releasePhotos = gate.resolve;
    window.photos = { pending: 0, painted: {} };
    HTMLImageElement.prototype.decode = async function () {
      await decode.call(this);
      if (!/\/(swimming|gaming)\.jpg$/.test(this.src)) return;
      window.photos.pending++;
      await gate.promise;
    };
    CanvasRenderingContext2D.prototype.drawImage = function (image, ...args) {
      draw.call(this, image, ...args);
      if (image instanceof HTMLImageElement && image.src.includes("/images/interests/")) {
        const { width, height } = this.canvas;
        window.photos.painted[image.src] = this.getImageData(width / 2, height / 2, 1, 1).data[3];
      }
    };
  });
  await reload.goto("/about");
  await reload.reload();
  await reload.waitForFunction(
    () => window.photos.pending === 2 && document.fonts.status === "loaded",
  );
  await reload.waitForSelector("canvas[data-backend]", { state: "attached" });
  await reload.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  assert.deepEqual(await reload.evaluate(() => window.photos.painted), {});
  await reload.evaluate(() => window.releasePhotos());
  await reload.waitForSelector("[data-painted]");
  await reload.waitForSelector("#initial-loader", { state: "detached" });
  assert.deepEqual(await reload.evaluate(() => Object.values(window.photos.painted)), [255, 255, 255]);
  await reload.close();

  const timedOut = await browser.newPage({ baseURL, reducedMotion: "reduce" });
  await monitorTransfers(timedOut);
  await timedOut.addInitScript(() => {
    Object.defineProperty(document.fonts, "ready", { value: new Promise(() => {}) });
    Object.defineProperty(navigator, "gpu", { value: undefined });
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === "webgl2" ? null : getContext.call(this, type, ...args);
    };
  });
  await timedOut.addInitScript(recordBrowserWork, true);
  const started = performance.now();
  const warning = timedOut.waitForEvent("console", {
    predicate: (message) =>
      message.type() === "warning" && message.text().includes("Portfolio startup timed out"),
    timeout: 25_000,
  });
  await timedOut.goto("/en/about");
  await timedOut.waitForFunction(() => window.probes.progress.at(-1) > 0, undefined, {
    timeout: 10_000,
  });
  await warning;
  assert.ok(performance.now() - started >= 14_900);
  await timedOut.waitForSelector("#initial-loader", { state: "detached", timeout: 1000 });
  assert.ok(await timedOut.evaluate(() => window.probes.progress.every((value) => value < 100)));
  assert.equal(await timedOut.evaluate(() => window.probes.ringIntro), false);
  await timedOut.locator('nav a[href$="/works"]').click();
  await timedOut.waitForURL("**/en/works");
  assert.equal(await timedOut.locator("#initial-loader").count(), 0);
  await timedOut.close();

  for (const [path, delayed, reducedMotion] of [
    ["/en/", "**/models/terrain*.glb", "no-preference"],
    ["/en/works", "**/images/interests/music.jpg", "reduce"],
    ["/en/about", "**/images/interests/music.jpg", "reduce"],
  ]) {
    const waiting = await browser.newPage({ baseURL, reducedMotion });
    await monitorTransfers(waiting);
    await waiting.addInitScript(recordBrowserWork, true);
    let startupTimedOut = false;
    waiting.on("console", (message) => {
      if (message.text().includes("Portfolio startup timed out")) startupTimedOut = true;
    });
    const release = Promise.withResolvers();
    const requested = waiting.waitForRequest(delayed);
    await waiting.route(delayed, async (route) => {
      await release.promise;
      await route.continue();
    });
    await waiting.goto(path, { waitUntil: "domcontentloaded" });
    await requested;
    await waiting.waitForSelector("canvas[data-backend]", { state: "attached" });
    if (path === "/en/works") await waiting.waitForSelector("[data-painted]");
    await waiting.waitForFunction(
      (pageFirst) => window.probes.progress.at(-1) >= (pageFirst ? 99 : 1),
      path === "/en/",
    );
    await waiting.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    assert.equal(await waiting.locator("[data-painted]").count(), path === "/en/works" ? 1 : 0);
    assert.ok(Number(await waiting.getByRole("progressbar").getAttribute("aria-valuenow")) < 100);
    assert.ok(await waiting.evaluate(() => window.probes.progress.every((value) => value < 100)));
    assert.equal(await waiting.evaluate(() => window.probes.ringIntro), false);
    if (path === "/en/") {
      const distance = await waiting.evaluate(() => {
        const logo = document.querySelector("#initial-loader .logo").getBoundingClientRect();
        const ring = document.querySelector("[data-ring]").getBoundingClientRect();
        return Math.hypot(
          logo.x + logo.width / 2 - (ring.x + ring.width / 2),
          logo.y + logo.height / 2 - (ring.y + ring.height / 2),
        );
      });
      assert.ok(distance <= 1, `Loader logo and ring centers differ by ${distance}px`);
    }
    release.resolve();
    await waiting.waitForSelector("[data-painted]", { timeout: 10000 });
    await waiting.waitForSelector("#initial-loader", { state: "detached", timeout: 5000 });
    assert.equal(startupTimedOut, false);
    if (path === "/en/" && reducedMotion === "no-preference") {
      assert.equal(await waiting.evaluate(() => window.probes.revealingIntro), true);
      assert.deepEqual(await waiting.evaluate(() => window.probes.handoff), {
        ready: true,
        marked: true,
        hidden: true,
      });
    } else assert.equal(await waiting.evaluate(() => window.probes.ringIntro), false);
    const values = await waiting.evaluate(() => window.probes.progress);
    assert.deepEqual(
      values,
      [...values].sort((a, b) => a - b),
    );
    if (reducedMotion === "no-preference") assert.equal(values.at(-1), 100);
    await waiting.close();
  }

  for (const [backend, mobile] of [
    ["WebGPU", false],
    ["WebGL2", true],
    ["HTML", false],
    ["HTML", true],
  ]) {
    const errors = [];
    async function open(viewport, deviceScaleFactor, locale, options = {}, rejectAdapter = false) {
      const page = await browser.newPage({
        baseURL,
        viewport,
        deviceScaleFactor,
        locale,
        colorScheme: "light",
        ...options,
      });

      page.on("response", (r) => {
        if (r.status() >= 400 && r.url().startsWith(baseURL))
          errors.push(r.status() + " " + r.url());
      });
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "warning" || message.type() === "error")
          console.log(backend, message.text().slice(0, 450));
      });
      await page.addInitScript(recordBrowserWork);
      if (stressCycles && backend !== "HTML") await page.addInitScript(recordTextures);
      await page.addInitScript(
        ({ backend, rejectAdapter }) => {
          if (rejectAdapter)
            Object.defineProperty(navigator, "gpu", {
              value: {
                async requestAdapter() {
                  window.probes.failures.push("adapter");
                  throw new Error("Injected adapter rejection");
                },
              },
            });
          else if (backend !== "WebGPU")
            Object.defineProperty(navigator, "gpu", { value: undefined });
          if (backend === "HTML") {
            const getContext = HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext = function (type, ...args) {
              if (type === "webgl2") {
                window.probes.failures.push("webgl2");
                if (rejectAdapter) throw new Error("Injected WebGL2 initialization failure");
                return null;
              }
              return getContext.call(this, type, ...args);
            };
          }
        },
        { backend, rejectAdapter },
      );
      return page;
    }
    const openInitialPage = () =>
      open(
        mobile ? { width: 390, height: 844 } : { width: 1000, height: 720 },
        mobile ? 2 : 1,
        mobile ? "en-US" : "ko-KR",
        { hasTouch: mobile && backend === "HTML" },
        mobile,
      );
    let page = await openInitialPage();
    const interestRequests = [];
    if (backend !== "HTML") await monitorTransfers(page);
    const shot = (name) =>
      page.screenshot({
        path:
          output +
          "/" +
          backend +
          (backend === "HTML" && mobile ? "-mobile" : "") +
          "-" +
          name +
          ".png",
      });
    const current = () =>
      page.evaluate(() => document.querySelector("canvas[data-backend]")?.dataset.backend);
    const nativeSize = async () => {
      await page.waitForFunction(() => {
        const canvas = document.querySelector("canvas[data-backend]");
        return (
          canvas &&
          canvas.width === Math.round(canvas.clientWidth * devicePixelRatio) &&
          canvas.height === Math.round(canvas.clientHeight * devicePixelRatio)
        );
      });
    };
    const settled = async (name) => {
      await page.waitForSelector('[data-painted]:not([inert]) [data-scene="' + name + '"]', {
        timeout: 15000,
      });
      assert.equal(await current(), backend);
      await nativeSize();
      console.log(backend, name, "settled");
    };
    const htmlSettled = async (name) => {
      await page.waitForSelector('[data-scene="' + name + '"]');
      await page.waitForSelector("#initial-loader", { state: "detached" });
      assert.equal(await page.locator("[data-painted]").count(), 0);
      assert.equal(await current(), undefined);
    };
    const imageWork = async () => {
      await page.waitForFunction(
        (opacity) => {
          const images = [...document.querySelectorAll(".interest-item img")];
          return (
            images.length === 3 &&
            images.every(
              (img) =>
                img instanceof HTMLImageElement &&
                img.hasAttribute("data-scene-image") &&
                img.complete &&
                img.naturalWidth > 0 &&
                getComputedStyle(img).opacity === opacity,
            )
          );
        },
        backend === "HTML" ? "1" : "0",
      );
      return {
        ...(await page.evaluate(() => ({
          decode: window.probes.decode,
          raster: window.probes.raster,
        }))),
        requests: [...interestRequests],
      };
    };
    const sameDocument = () => page.evaluate(() => window.probes.hydrated === true);
    const listeners = () => page.evaluate(() => window.probes.listeners());
    const checkTheme = async () => {
      const waitTheme = (theme) =>
        page.waitForFunction(
          (theme) =>
            document.documentElement.dataset.theme === theme &&
            !document.documentElement.style.getPropertyValue("--background"),
          theme,
        );
      async function osTheme(colorScheme) {
        await page.evaluate(() => {
          window.probes.osChanged = false;
          matchMedia("(prefers-color-scheme: dark)").addEventListener(
            "change",
            () => {
              window.probes.osChanged = true;
            },
            { once: true },
          );
        });
        await page.emulateMedia({ colorScheme });
        await page.waitForFunction(() => window.probes.osChanged);
        await waitTheme(colorScheme);
      }
      await osTheme("dark");
      await osTheme("light");
      const toggle = page.locator(".theme-toggle");
      const label = await toggle.getAttribute("aria-label");
      await toggle.evaluate((button) => {
        button.click();
        button.click();
        button.click();
      });
      await waitTheme("dark");
      assert.notEqual(await toggle.getAttribute("aria-label"), label);
      await toggle.evaluate((button) => button.click());
      await osTheme("dark");
      await osTheme("light");
      assert.equal(await toggle.getAttribute("aria-label"), label);
    };
    const prefix = mobile ? "/en" : "/ko";
    if (backend === "WebGPU") {
      await page.goto("/");
      await page.waitForSelector("#initial-loader", { state: "detached" });
      await settled("home");
      await shot("intro");
    }
    if (mobile && backend === "WebGL2") {
      await page.goto(prefix + "/works");
      await page.waitForSelector("#initial-loader", { state: "detached" });
      await settled("works");
      assert.deepEqual(await page.evaluate(() => window.probes.failures), ["adapter"]);
    }
    // Measure a cold direct visit separately from the preceding document.
    if (backend !== "HTML") {
      await page.close();
      page = await openInitialPage();
    }
    await monitorTransfers(page, (url) => {
      if (interestPath(url)) interestRequests.push(url);
    });
    await page.goto(prefix + "/about");
    await page.waitForSelector("#initial-loader", { state: "detached" });
    if (backend === "HTML") {
      await htmlSettled("about");
      // Three.js retries a null context without attributes; a thrown error stops the probe.
      assert.deepEqual(
        await page.evaluate(() => window.probes.failures),
        mobile ? ["adapter", "webgl2"] : ["webgl2", "webgl2"],
      );
      const before = await imageWork();
      assert.equal(before.requests.length, 3);
      assert.deepEqual(Object.values(before.decode), [1, 1, 1]);
      assert.deepEqual(before.raster, {});
      await page.evaluate(() => {
        window.probes.hydrated = true;
      });
      const beforeListeners = await listeners();
      await shot("about");
      await page.locator('nav a[href$="/works"]').focus();
      await page.keyboard.press("Enter");
      await page.waitForURL("**/works");
      assert.equal(await page.locator("h1").innerText(), "Works");
      await htmlSettled("works");
      assert.ok(await sameDocument());
      await page.goBack();
      await htmlSettled("about");
      assert.ok(await sameDocument());
      assert.deepEqual(await imageWork(), before);
      assert.deepEqual(await listeners(), beforeListeners);
      await checkTheme();
      await page.setViewportSize({ width: mobile ? 844 : 390, height: mobile ? 390 : 844 });
      await htmlSettled("about");
      assert.deepEqual(await imageWork(), before);
      await page.goto("/contact");
      await htmlSettled("contact");
      await page.waitForFunction(
        (lang) => document.documentElement.lang === lang,
        mobile ? "en" : "ko",
      );
      await page.evaluate(() => {
        Object.defineProperty(navigator, "languages", { value: ["fr-FR", "en-US"] });
        window.dispatchEvent(new Event("languagechange"));
      });
      await page.waitForFunction(
        () => document.documentElement.lang === "en" && document.title === "Contact | Hyunjin Kim",
      );
      assert.deepEqual(errors, []);
      console.log("HTML keyboard navigation passed");
      await page.close();
      continue;
    }
    assert.equal(await current(), backend);
    await settled("about");
    await page.evaluate(() => {
      window.probes.hydrated = true;
    });
    const beforeListeners = await listeners();
    const session = await page.context().newCDPSession(page);
    async function changeDpr() {
      const { width, height } = page.viewportSize();
      const scale = await page.evaluate(() => (devicePixelRatio === 1 ? 2 : 1));
      await session.send("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: scale,
        mobile: false,
      });
      await nativeSize();
      assert.equal(await page.evaluate(() => devicePixelRatio), scale);
    }
    await changeDpr();
    await changeDpr();
    await shot("about");
    const beforeImages = await imageWork();
    assert.equal(beforeImages.requests.length, 3);
    assert.deepEqual(Object.values(beforeImages.decode), [1, 1, 1]);
    assert.equal(Object.keys(beforeImages.raster).length, 3);
    const initial = await page.locator(".selection").evaluate((el) => el.style.transform);
    await page.locator('nav a[href$="/works"]').click();
    await page.waitForSelector('[data-painted][inert] [data-scene="works"]');
    await page.waitForFunction(
      (s) => document.querySelector(".selection").style.transform !== s,
      initial,
    );
    assert.equal(
      await page
        .locator("[data-scene-text]")
        .first()
        .evaluate((el) => getComputedStyle(el).webkitTextFillColor),
      "rgba(0, 0, 0, 0)",
    );
    await shot("indicator");
    await page.locator('nav a[href$="/contact"]').click();
    await settled("contact");
    await page.locator('nav a[href$="/about"]').click();
    await settled("about");
    assert.ok(await sameDocument());
    assert.deepEqual(await imageWork(), beforeImages);
    assert.deepEqual(await listeners(), beforeListeners);
    await page.locator('nav a[href$="/works"]').click();
    await settled("works");
    await page.locator('nav a[href$="/contact"]').click();
    await settled("contact");
    await page.goBack();
    await settled("works");
    await page.goForward();
    await settled("contact");
    const openWidth = await page.locator("nav").evaluate((el) => el.offsetWidth);
    await page.locator(".liquid-button").click();
    await page.waitForSelector('[data-painted][inert] [data-scene="home"]');
    await page.waitForFunction((width) => {
      const nav = document.querySelector("nav");
      return nav.offsetWidth > 0 && nav.offsetWidth < width && nav.inert;
    }, openWidth);
    await settled("home");
    assert.equal(await page.locator("nav").evaluate((el) => el.offsetWidth), 0);
    await shot("home");
    await page.locator(".liquid-button").click();
    await page.waitForSelector('[data-painted][inert] [data-scene="about"]');
    await page.evaluate(async () => {
      for (let i = 0; i < 30; i++) await new Promise(requestAnimationFrame);
    });
    await shot("drops");
    await settled("about");
    // The renderer retains one landscape after its first in-app Home visit.
    const warmListeners = await listeners();
    assert.deepEqual(warmListeners, {
      ...beforeListeners,
      "window:blur": (beforeListeners["window:blur"] ?? 0) + 1,
      "window:pointermove": (beforeListeners["window:pointermove"] ?? 0) + 1,
    });
    await page.locator('nav a[href$="/works"]').click();
    await page.waitForSelector('[data-painted][inert] [data-scene="works"]');
    await page.evaluate(async () => {
      for (let i = 0; i < 16; i++) await new Promise(requestAnimationFrame);
    });
    await shot("lens");
    await settled("works");
    await page.locator('nav a[href$="/about"]').click();
    await settled("about");
    await page.locator("nav a.home").click();
    await settled("home");
    await page.locator(".liquid-button").click();
    await settled("about");
    if (!mobile || stressCycles) {
      // 홈에서는 메뉴가 접히므로 같은 출처의 링크로 SvelteKit 이동을 실행한다.
      async function visit(name) {
        const path = prefix + "/" + (name === "home" ? "" : name);
        await page.evaluate((path) => {
          const a = document.createElement("a");
          a.href = path;
          document.body.append(a);
          a.click();
          a.remove();
        }, path);
        await settled(name);
      }
      if (!mobile)
        for (const name of ["contact", "home", "works", "home", "contact", "about"])
          await visit(name);
      if (stressCycles) {
        const canvas = await page.locator("canvas").elementHandle();
        const routes = ["works", "contact", "home", "works", "about"];
        const snapshots = [];
        for (let cycle = 0; cycle <= stressCycles; cycle++) {
          for (const [index, name] of routes.entries()) {
            await visit(name);
            assert.ok(await sameDocument());
            const counts = await page.evaluate((canvas) => {
              const canvases = document.querySelectorAll("canvas");
              return {
                sameCanvas: canvases.length === 1 && canvases[0] === canvas,
                ...window.textureCounts(),
              };
            }, canvas);
            assert.ok(counts.sameCanvas, `${backend} replaced or added a canvas on ${name}`);
            assert.ok(counts[backend === "WebGPU" ? "webgpu" : "webgl"] > 0);
            if (cycle === 0) snapshots.push(counts);
            else
              assert.deepEqual(
                counts,
                snapshots[index],
                `${backend} texture count changed on ${name}, cycle ${cycle}`,
              );
          }
        }
        await canvas.dispose();
        console.log(
          backend,
          `${stressCycles * routes.length} measured route changes; settled texture counts matched warmup`,
        );
      }
    }
    assert.ok(await sameDocument());
    assert.deepEqual(await listeners(), warmListeners);
    const toggle = page.locator(".theme-toggle");
    await toggle.click({ delay: 120 });
    await page.waitForFunction(() =>
      document.documentElement.style.getPropertyValue("--background"),
    );
    await page.waitForFunction(
      () =>
        !document.documentElement.style.getPropertyValue("--background") &&
        !document.querySelector(".theme-toggle").style.scale,
    );
    await page.evaluate(
      (systemLanguage) => {
        Object.defineProperty(navigator, "languages", { value: [systemLanguage] });
        window.dispatchEvent(new Event("languagechange"));
      },
      mobile ? "ko-KR" : "en-US",
    );
    await page.waitForFunction(
      (lang) =>
        document.documentElement.lang === lang &&
        document.querySelector('nav a[href$="/works"]').pathname === `/${lang}/works`,
      prefix.slice(1),
    );
    await page.setViewportSize({
      width: mobile ? 844 : 390,
      height: mobile ? 390 : 844,
    });
    await nativeSize();
    await shot("resized");
    await checkTheme();
    await changeDpr();
    // 한글이 포함된 폭 1206픽셀의 기기 화면을 재현한다.
    await page.close();
    page = await open({ width: 402, height: 714 }, 3, "ko-KR");
    await monitorTransfers(page);
    await page.goto("/ko/about");
    await page.waitForSelector("#initial-loader", { state: "detached" });
    await settled("about");
    const size = await page.locator("canvas").evaluate((c) => [c.width, c.height]);
    assert.deepEqual(size, [1206, 2142]);
    console.log(backend, "DPR 3", size);
    const png = await shot("native");
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], size);
    const safeArea = await page.context().newCDPSession(page);
    await safeArea.send("Emulation.setSafeAreaInsetsOverride", {
      insets: { top: 62, bottom: 34 },
    });
    await page.waitForFunction(
      () =>
        Math.abs(innerHeight - document.querySelector("nav").getBoundingClientRect().bottom - 50) <
        1,
    );
    assert.deepEqual(
      await page.locator("canvas").evaluate((c) => {
        const rect = c.getBoundingClientRect();
        return [rect.top, rect.bottom, c.width, c.height];
      }),
      [0, 714, 1206, 2142],
    );
    // 배너가 없어도 상단 조작 영역에 안전 여백이 적용된다.
    const top = await page.locator(".top-controls").evaluate((container) => {
      const notice = container.previousElementSibling?.matches(".construction-notice")
        ? container.previousElementSibling
        : null;
      const inset = notice?.getBoundingClientRect().bottom ?? 62;
      return [...container.querySelectorAll(".liquid-header,.theme-toggle")].map(
        (el) => el.getBoundingClientRect().top - inset,
      );
    });
    assert.deepEqual(top, [16, 16]);
    await shot("safe-area");
    await page.locator("nav a.home").click();
    await page.waitForSelector('[data-painted][inert] [data-scene="home"]');
    await nativeSize();
    await settled("home");
    await shot("native-home");
    await page.locator(".liquid-button").click();
    await page.waitForSelector('[data-painted][inert] [data-scene="about"]');
    await nativeSize();
    await settled("about");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.locator('nav a[href$="/works"]').click();
    await settled("works");
    assert.equal(await page.locator("canvas").count(), 1);
    if (mobile) {
      const beforeRestore = await listeners();
      await page.evaluate(() => {
        const ext = document
          .querySelector("canvas")
          .getContext("webgl2")
          .getExtension("WEBGL_lose_context");
        window.restore = () => ext.restoreContext();
        ext.loseContext();
      });
      await page.waitForFunction(() => !document.querySelector("[data-painted]"));
      await page.evaluate(() => window.restore());
      await settled("works");
      // Restoring on Works does not recreate the disposed landscape.
      assert.equal(beforeRestore["window:pointermove"], 1);
      delete beforeRestore["window:pointermove"];
      beforeRestore["window:blur"]--;
      assert.deepEqual(await listeners(), beforeRestore);
    }
    if (mobile) {
      await page.close();
      const screen = { width: 402, height: 874 };
      page = await open({ width: 402, height: 714 }, 3, "ko-KR", {
        screen,
        hasTouch: true,
      });
      const device = await page.context().newCDPSession(page);
      const assets = [];
      interestRequests.length = 0;
      await monitorTransfers(page, (url) => {
        if (interestPath(url)) interestRequests.push(url);
        const { pathname } = new URL(url);
        if (/\.(jpg|hdr|glb|png)$/.test(pathname)) assets.push(pathname);
      });
      // Safari는 상태 표시줄이 화면을 가려도 상단 여백을 0으로 보고할 수 있다.
      await page.goto("/ko/");
      await page.waitForSelector("#initial-loader", { state: "detached" });
      await settled("home");
      const initialAssets = [...assets];
      assert.equal(assets.filter((path) => path.endsWith(".hdr")).length, 2);
      assert.equal(assets.filter((path) => path.endsWith(".glb")).length, 2);
      assert.ok(assets.includes("/models/terrain-mobile.glb"));
      assert.equal(assets.filter((path) => path.includes("/images/interests/")).length, 3);
      assert.equal(new Set(assets).size, assets.length);
      for (const height of [714, 780, 714]) {
        await device.send("Emulation.setDeviceMetricsOverride", {
          width: screen.width,
          height,
          screenWidth: screen.width,
          screenHeight: screen.height,
          deviceScaleFactor: 3,
          mobile: true,
        });
        await nativeSize();
        const bounds = await page.locator("canvas").evaluate((canvas) => {
          const { top, bottom } = canvas.getBoundingClientRect();
          const hero = document.querySelector('[data-scene="home"]');
          return [top, bottom, scrollY, hero.getBoundingClientRect().top];
        });
        assert.deepEqual(bounds, [-192, 906, 192, 0]);
      }
      await page.locator(".liquid-button").click();
      await settled("about");
      const images = page.locator("img[data-scene-image]");
      assert.equal(await images.count(), 3);
      assert.ok(
        await images.evaluateAll((nodes) =>
          nodes.every(
            (image) =>
              image.complete && image.naturalWidth && getComputedStyle(image).opacity === "0",
          ),
        ),
      );
      assert.deepEqual(assets, initialAssets);
      const before = await imageWork();
      assert.equal(before.requests.length, 3);
      assert.deepEqual(Object.values(before.decode), [1, 1, 1]);
      assert.deepEqual(Object.values(before.raster), [1, 1, 1]);
      const scrollport = page.locator("[data-scrollport]");
      const controlsBefore = await page.evaluate(() => ({
        y: scrollY,
        top: document.querySelector(".top-controls").getBoundingClientRect().top,
        bottom: document.querySelector(".dock").getBoundingClientRect().bottom,
      }));
      await scrollport.evaluate((el) => {
        el.scrollTop = 300;
      });
      await page.waitForFunction(() => document.querySelector("[data-scrollport]").scrollTop > 0);
      assert.deepEqual(
        await page.evaluate(() => ({
          y: scrollY,
          top: document.querySelector(".top-controls").getBoundingClientRect().top,
          bottom: document.querySelector(".dock").getBoundingClientRect().bottom,
        })),
        controlsBefore,
      );
      await page.locator("nav a.home").click();
      await settled("home");
      assert.deepEqual(assets, initialAssets);
      assert.equal(await page.locator("#initial-loader").count(), 0);
      assert.deepEqual(
        await page
          .locator('[data-scene="home"]')
          .evaluate((hero) => [scrollY, hero.getBoundingClientRect().top]),
        [192, 0],
      );
      await page.locator(".liquid-button").click();
      await settled("about");
      assert.deepEqual(await imageWork(), before);
      assert.deepEqual(assets, initialAssets);
      console.log(
        backend,
        "DPR 3 interest raster bytes (RGBA estimate)",
        await page.evaluate(() =>
          Object.values(window.probes.rasterBytes)
            .flat()
            .reduce((sum, bytes) => sum + bytes, 0),
        ),
      );
    }
    assert.deepEqual(errors, []);
    console.log(backend, "passed");
    await page.close();
  }
} finally {
  await browser.close();
  await server?.close();
}
