<script lang="ts">
  import { onMount } from "svelte";

  let canvas: HTMLCanvasElement;

  onMount(() => {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    function draw(context: CanvasRenderingContext2D) {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;

      if (!width || !height) return;

      const styles = getComputedStyle(document.documentElement);

      const background = styles.getPropertyValue("--background").trim();
      const gridLine = styles.getPropertyValue("--grid-line").trim();
      const gridCross = styles.getPropertyValue("--grid-cross").trim();

      const scale = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);

      context.setTransform(
        canvas.width / width,
        0,
        0,
        canvas.height / height,
        0,
        0,
      );

      // Background
      context.fillStyle = background;
      context.fillRect(0, 0, width, height);

      // Grid
      const step = width < 768 ? 32 : 48;
      const crossSize = 8;

      const centerX = width / 2;
      const centerY = height / 2;

      const offsetX = centerX % step;
      const offsetY = centerY % step;

      context.fillStyle = gridLine;

      for (let x = offsetX; x < width; x += step) {
        context.fillRect(x, 0, 1, height);
      }

      for (let y = offsetY; y < height; y += step) {
        context.fillRect(0, y, width, 1);
      }

      // Cross markers
      const crossStep = step * 4;
      const crossOffsetX = centerX % crossStep;
      const crossOffsetY = centerY % crossStep;

      context.beginPath();

      for (let x = crossOffsetX; x < width + crossSize; x += crossStep) {
        for (let y = crossOffsetY; y < height + crossSize; y += crossStep) {
          context.moveTo(x - crossSize, y);
          context.lineTo(x + crossSize, y);
          context.moveTo(x, y - crossSize);
          context.lineTo(x, y + crossSize);
        }
      }

      context.strokeStyle = gridCross;
      context.lineWidth = 1;
      context.stroke();
    }

    draw(ctx);

    const resizeObserver = new ResizeObserver(() => draw(ctx));
    resizeObserver.observe(canvas);

    const themeObserver = new MutationObserver(() => draw(ctx));
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    return () => {
      resizeObserver.disconnect();
      themeObserver.disconnect();
    };
  });
</script>

<canvas bind:this={canvas} data-page-background aria-hidden="true"></canvas>

<style>
  canvas {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    z-index: -1;
    pointer-events: none;
    background: var(--background);
  }
</style>
