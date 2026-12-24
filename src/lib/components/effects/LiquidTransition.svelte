<script lang="ts">
  import type { Snippet } from "svelte";
  import type { TransitionSettings } from "../../effects/liquid-transition/controller.js";
  import { registerNavigation } from "../../effects/liquid-transition/navigation.js";
  let {
    children,
    mode = "lens",
    backend = "Auto",
    duration,
    collapseStyle,
    background,
    grid = false,
  }: TransitionSettings & { children: Snippet } = $props();
  let content: HTMLDivElement;
  let host: HTMLDivElement;
  let cover: HTMLDivElement;
  let gpu: HTMLDivElement;

  registerNavigation(
    () => ({ content, host, cover, gpu }),
    () => ({ mode, backend, duration, collapseStyle, background, grid }),
  );
</script>

<div class="content" bind:this={content}>{@render children()}</div>
<div
  class="transition-host"
  bind:this={host}
  aria-hidden="true"
  inert
  data-liquid-ignore
>
  <div class="gpu" bind:this={gpu}></div>
  <div class="cover" bind:this={cover}></div>
</div>

<style>
  .content {
    display: flow-root;
    width: 100%;
    min-height: 100dvh;
  }

  .transition-host {
    position: fixed;
    inset: 0;
    z-index: 9999;
    visibility: hidden;
    overflow: hidden;
    pointer-events: none;
  }
  .gpu,
  .cover {
    position: absolute;
    inset: 0;
    overflow: hidden;
  }
  .gpu {
    visibility: hidden;
  }
  .cover {
    z-index: 1;
    visibility: hidden;
  }
</style>
