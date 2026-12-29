<script lang="ts">
  import { press } from "#lib/effects/ui/press.ts";
  import { getLanguage } from "#lib/i18n.svelte.ts";
  import { nextNavigationItem } from "#lib/navigation.ts";

  const language = getLanguage();
  const nextPage = nextNavigationItem("/")!;
</script>

<main>
  <section class="hero" data-scene="home">
    <div class="content">
      <div data-ring aria-hidden="true"></div>

      <a {@attach press} href={language.href(nextPage.href)} class="liquid-button">
        <span data-scene-text>Continue</span>
      </a>
    </div>
  </section>
</main>

<style>
  .hero {
    display: flex;
    position: relative;
    min-height: 100dvh;
    box-sizing: border-box;
    overflow: hidden;
    flex-direction: column;
    justify-content: center;
    padding: var(--page-gutter);
    padding-inline: max(var(--page-gutter), var(--safe-inline));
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

  [data-ring] {
    width: min(65vw, 42dvh, 1024px);
    aspect-ratio: 1;
    flex-shrink: 0;
    pointer-events: none;
  }
</style>
