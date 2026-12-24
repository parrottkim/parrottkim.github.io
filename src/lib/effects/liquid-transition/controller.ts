import { requestEffectsFrame, cancelEffectsFrame } from "../core/frame.js";
import {
  durations,
  renderers,
  type TransitionMode,
  type Backend,
  type BackendStatus,
  type CollapseStyle,
} from './modes.js';
import { createBackend } from './engine/backends.js';
import { scene } from './motion/scene.js';

const order = renderers;
export interface TransitionSettings {
  mode?: TransitionMode;
  collapseStyle?: CollapseStyle;
  backend?: Backend;
  duration?: number;
  grid?: boolean;
  background?: string;
}
export interface TransitionOptions extends TransitionSettings {
  reverse?: boolean;
  pages?: { outgoing: HTMLCanvasElement; incoming: HTMLCanvasElement; backdrop?: HTMLCanvasElement };
  paint: (
    ctx: CanvasRenderingContext2D,
    incoming: boolean,
    width: number,
    height: number,
  ) => void;
  onFrame?: (frame: {
    plain: HTMLCanvasElement;
    glass: HTMLCanvasElement;
    opacity: number;
    progress: number;
    dpr: number;
    width: number;
    height: number;
  }) => void;
  onBackend?: (name: BackendStatus) => void;
  onFinish?: () => void;
  onError?: (error: unknown) => void;
}
export type TransitionPlayer = ReturnType<typeof createTransition>;

function context(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  return ctx;
}

// Every instance owns its canvases, animation clock and GPU resources.
export function createTransition(
  host: HTMLElement,
  initial: TransitionOptions,
) {
  let options = initial;
  let backend = initial.backend ?? 'Auto';
  function layer() {
    const el = document.createElement('canvas');
    el.setAttribute('aria-hidden', 'true');
    el.setAttribute('data-liquid-ignore', '');
    el.style.cssText =
      'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none';
    host.append(el);
    return el;
  }
  const plain = layer(),
    source = document.createElement('canvas'),
    scratch = document.createElement('canvas');
  let ink = scratch;
  let mode = options.mode ?? 'collapse',
    canvas: HTMLCanvasElement,
    engine: Awaited<ReturnType<typeof createBackend>> | null = null,
    w = 0,
    h = 0,
    dpr = 1,
    p = 0,
    seed = Math.random(),
    rev = 0,
    layersReady = false;
  let requested = false,
    playing = false,
    start: number | null = null,
    frame: number | null = null,
    disposed = false,
    failed = false,
    active = -1,
    generation = 0;

  function paint(ctx: CanvasRenderingContext2D, incoming: boolean) {
    ctx.save();
    options.paint(ctx, incoming, w, h);
    ctx.restore();
  }
  function schedule() {
    if (requested && !disposed && engine && frame === null && w && h)
      frame = requestEffectsFrame(draw);
  }
  // Keep the grid in screen space so only the glass edges refract it.
  function createGrid(ctx: CanvasRenderingContext2D, background: string) {
    const spacing = 48;
    const tile = document.createElement('canvas');
    const size = Math.max(1, Math.round(spacing * dpr));
    tile.width = tile.height = size;
    const g = context(tile);
    g.fillStyle = background;
    g.fillRect(0, 0, size, size);
    g.fillStyle = '#dfe3e7';
    const line = Math.max(1, Math.round(dpr * 0.75));
    g.fillRect(0, 0, size, line);
    g.fillRect(0, 0, line, size);
    const pattern = ctx.createPattern(tile, 'repeat');
    if (!pattern) return background;
    pattern.setTransform(new DOMMatrix().scale(spacing / size));
    return pattern;
  }
  function resize() {
    if (!engine) return;
    const width = plain.clientWidth, height = plain.clientHeight;
    const ratio = Math.min(window.devicePixelRatio || 1, 2, engine.limit / Math.max(1, width, height));
    if (width === w && height === h && dpr === ratio) return;
    w = width;
    h = height;
    dpr = ratio;
    plain.width = source.width = Math.max(1, Math.round(w * dpr));
    plain.height = source.height = Math.max(1, Math.round(h * dpr));
    layersReady = false;
    schedule();
  }
  function draw(now: number) {
    frame = null;
    if (disposed || !engine || !w || !h) return;
    if (playing) {
      const duration = options.duration ?? durations[mode] ?? durations.collapse;
      start ??= now - p * duration;
      p = duration > 0 ? Math.max(0, Math.min(1, (now - start) / duration)) : 1;
    }
    let opacity: number;
    try {
      const s = scene(w, h, mode, p, { ...options, seed });
      const c = context(source);
      c.setTransform(source.width / w, 0, 0, source.height / h, 0, 0);
      const b = context(plain);
      b.setTransform(plain.width / w, 0, 0, plain.height / h, 0, 0);
      if (!layersReady) {
        const { background = '#f2f3f4', grid = true, pages } = options;
        c.fillStyle = grid ? createGrid(c, background) : background;
        c.fillRect(0, 0, w, h);
        if (pages?.backdrop) c.drawImage(pages.backdrop, 0, 0, w, h);
        // Lens samples two complete pages. Drops sample transparent ink over source.
        const page = s.reveal ? pages?.incoming : pages?.outgoing;
        const compositeLens = s.mode === 'lens';
        if (!grid && !compositeLens && page && page.width === source.width && page.height === source.height) {
          ink = page;
        } else {
          ink = scratch;
          ink.width = source.width;
          ink.height = source.height;
          const text = context(ink);
          text.setTransform(ink.width / w, 0, 0, ink.height / h, 0, 0);
          if (s.mode === 'lens') text.drawImage(source, 0, 0, w, h);
          paint(text, s.reveal);
        }
        if (s.mode === 'lens') {
          paint(c, !s.reveal);
          b.drawImage(source, 0, 0, w, h);
        }
        if (s.mode !== 'stack' && s.mode !== 'lens') {
          b.drawImage(source, 0, 0, w, h);
          paint(b, !s.reveal);
        }
        layersReady = true;
        rev++;
      }
      if (s.mode === 'stack') {
        b.drawImage(source, 0, 0, w, h);
        b.save();
        b.translate(w / 2, h / 2);
        b.scale(s.scale, s.scale);
        b.translate(-w / 2, -h / 2);
        paint(b, !s.reveal);
        b.restore();
      }
      if (s.glass > 0 || active === order.length - 1) {
        engine.render(w, h, dpr, { ...s, breakup: true, ink }, source, rev);
      }
      opacity = s.count ? s.glass : 0;
      canvas.style.opacity = String(opacity);
    } catch (error) {
      if (active < order.length - 1) select(active + 1);
      else {
        playing = false;
        options.onError?.(error);
      }
      return;
    }
    options.onFrame?.({
      plain, glass: canvas, opacity,
      progress: p,
      dpr,
      width: source.width,
      height: source.height,
    });
    if (playing && p === 1) {
      playing = false;
      options.onFinish?.();
    } else if (playing) schedule();
  }

  async function select(from: number) {
    const token = ++generation;
    failed = false;
    active = -1;
    start = null;
    engine?.dispose();
    engine = null;
    options.onBackend?.('…');
    for (let i = from; i < order.length; i++) {
      canvas?.remove();
      const next = (canvas = layer());
      try {
        const candidate = await createBackend(order[i], next, () => {
          if (token === generation && active === i) select(i + 1);
        });
        if (token !== generation) {
          candidate.dispose();
          return;
        }
        engine = candidate;
        active = i;
        layersReady = false;
        resize();
        schedule();
        options.onBackend?.(order[i]);
        return;
      } catch (error) {
        if (token !== generation) return;
        engine?.dispose();
        engine = null;
        if (i === order.length - 1) {
          failed = true;
          options.onError?.(error);
        }
      }
    }
  }
  function selectBackend(name: Backend = 'Auto') {
    backend = name;
    if (!disposed) void select(name === 'Auto' ? 0 : order.indexOf(name));
  }
  function stop() {
    if (frame !== null) cancelEffectsFrame(frame);
    frame = null;
    playing = requested = layersReady = false;
    start = null;
    ink = scratch;
    options = initial;
  }
  const observer = new ResizeObserver(resize);
  observer.observe(plain);
  window.addEventListener('resize', resize);
  selectBackend(options.backend);
  return {
    selectBackend,
    stop,
    play(next: TransitionMode = mode, run: TransitionOptions = initial) {
      if (disposed) return;
      stop();
      options = run;
      if (failed || (run.backend ?? backend) !== backend) selectBackend(run.backend ?? backend);
      resize();
      mode = next;
      if (mode === 'rain' || mode === 'dissolve' || mode === 'converge')
        seed = Math.random();
      layersReady = false;
      p = 0;
      start = null;
      requested = true;
      playing = true;
      schedule();
    },
    seek(progress: number) {
      requested = true;
      playing = false;
      p = Math.max(0, Math.min(1, progress));
      schedule();
    },
    destroy() {
      if (disposed) return;
      disposed = true;
      generation++;
      observer.disconnect();
      window.removeEventListener('resize', resize);
      stop();
      engine?.dispose();
      engine = null;
      plain.remove();
      canvas?.remove();
    },
  };
}
