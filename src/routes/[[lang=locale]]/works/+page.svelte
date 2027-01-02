<script lang="ts">
  import { onMount, tick } from "svelte";
  import { getLanguage } from "#lib/i18n.svelte.ts";
  import { galleryPose, perspective, projectCount } from "#lib/works/gallery.ts";

  const language = getLanguage();
  let section: HTMLElement;
  let stage: HTMLDivElement;
  let scrollport: HTMLElement;
  let width = $state(260);
  let progress = $state(0);
  let active = $derived(Math.round(progress));
  const projects = Array.from({ length: projectCount }, (_, i) => i + 1);
  const step = () => Math.max(1, scrollport.clientHeight * 0.65);

  function select(index: number) {
    if (!scrollport) return;
    scrollport.scrollTo({ top: Math.max(0, Math.min(projectCount - 1, index)) * step(), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }

  onMount(() => {
    scrollport = section.closest<HTMLElement>("[data-scrollport]")!;
    let pending = false;
    let disposed = false;
    async function update() {
      progress = Math.max(0, Math.min(projectCount - 1, scrollport.scrollTop / step()));
      width = Math.min(stage.clientWidth * 0.40, 360, stage.clientHeight * 0.82);
      if (pending) return;
      pending = true;
      await tick();
      pending = false;
      if (!disposed) document.dispatchEvent(new CustomEvent("glassmotion", { detail: true }));
    }
    const observer = new ResizeObserver(update);
    observer.observe(stage);
    scrollport.addEventListener("scroll", update, { passive: true });
    void update();
    return () => {
      disposed = true;
      observer.disconnect();
      scrollport.removeEventListener("scroll", update);
    };
  });
</script>

<section class="works" data-scene="works" bind:this={section} style:min-height={`calc(100dvh + ${(projectCount - 1) * 65}dvh)`}>
  <div class="gallery">
    <h1>{language.text.pages.works.heading}</h1>
    <div class="stage" bind:this={stage} style:perspective={`${perspective}px`}>
      {#each projects as project, i (project)}
        {@const pose = galleryPose(i - progress, width)}
        <button type="button" class="card" data-gallery-glass data-gallery-depth={pose.z} aria-label={`Project ${project}`} aria-current={active === i ? "true" : undefined} onclick={() => select(i)} style:width={`${width}px`} style:height={`${width * 1.18}px`} style:transform={`translate(-50%, -50%) translate3d(${pose.x}px, 0, ${pose.z}px) rotateY(${pose.angle}rad)`} style:z-index={projectCount - Math.round(Math.abs(i - progress))} style:visibility={Math.abs(i - progress) > 2.5 ? "hidden" : "visible"}>
          {#each ["tl", "tr", "br", "bl"] as corner}
            <span class={`corner ${corner}`} data-gallery-corner aria-hidden="true"></span>
          {/each}
          <span class="art" style:--hue={String(185 + i * 24)}><span></span></span>
          <span class="label">Project {String(project).padStart(2, "0")}</span>
        </button>
      {/each}
    </div>
    <div class="pagination">
      <button type="button" aria-label="Previous project" disabled={active === 0} onclick={() => select(active - 1)}>←</button>
      <span aria-live="polite">{String(active + 1).padStart(2, "0")} / {String(projectCount).padStart(2, "0")}</span>
      <button type="button" aria-label="Next project" disabled={active === projectCount - 1} onclick={() => select(active + 1)}>→</button>
    </div>
  </div>
</section>

<style>
  .works { position: relative; }
  .gallery { position: sticky; top: 0; height: 100dvh; display: grid; grid-template-rows: auto minmax(0, 1fr) auto; padding-block: max(100px, var(--navigation-clearance)) var(--navigation-clearance); text-align: center; }
  h1 { font-size: var(--font-size-h2); }
  .stage { position: relative; overflow: clip; }
  .card { position: absolute; left: 50%; top: 50%; display: grid; grid-template-rows: minmax(0, 1fr) auto; gap: 12px; padding: 12px; border-radius: 12px; border: 1px solid var(--border); background: var(--glass-button-fill); text-align: left; cursor: pointer; backface-visibility: hidden; }
  :global(.content[data-painted]) .card { background: transparent; border-color: transparent; }
  .corner { position: absolute; width: 0; height: 0; pointer-events: none; }
  .tl { top: 0; left: 0; } .tr { top: 0; right: 0; } .br { bottom: 0; right: 0; } .bl { bottom: 0; left: 0; }
  .art { display: grid; place-items: center; overflow: hidden; border-radius: 8px; background: linear-gradient(145deg, hsl(var(--hue) 24% 68%), hsl(var(--hue) 30% 24%)); }
  .art span { width: 45%; aspect-ratio: 1; border: 8px solid #ffffff65; border-radius: 40%; transform: rotate(-25deg); }
  .label { font-size: var(--font-size-label); }
  .pagination { display: flex; justify-content: center; align-items: center; gap: 24px; font-variant-numeric: tabular-nums; }
  .pagination button { padding: 8px 16px; cursor: pointer; }
  .pagination button:disabled { opacity: .3; cursor: default; }
</style>
