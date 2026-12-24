<script lang="ts">
  import ContinueLink from "#lib/components/layout/ContinueLink.svelte";
  import HeroBackground from "#lib/components/sections/hero/HeroBackground.svelte";
  import LiquidRing from "#lib/components/sections/hero/LiquidRing.svelte";

  let ring: ReturnType<typeof LiquidRing> | undefined;
</script>

<main>
  <section class="hero" data-transition-frame>
    <HeroBackground
      onFrame={(renderer, pointer, night) => ring?.render(renderer, pointer, night)}
    />

    <div class="content">
      <LiquidRing bind:this={ring} />

      <ContinueLink />
    </div>
  </section>
</main>

<style>
  .hero {
    display: flex;
    position: relative;
    min-height: var(--page-height);
    height: 100dvh;
    overflow: hidden;
    flex-direction: column;
    justify-content: center;
    padding: var(--page-gutter);
    background: var(--hero-background);
    color: var(--hero-foreground);
  }

  .content {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 24px;
  }
</style>
