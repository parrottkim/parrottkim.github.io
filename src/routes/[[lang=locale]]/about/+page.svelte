<script lang="ts">
  import ContinueLink from "#lib/components/layout/ContinueLink.svelte";
  import { getLanguage } from "#lib/i18n.svelte.ts";
  const language = getLanguage();
</script>

<section class="about" data-transition-frame>
  <h1>ABOUT</h1>
  <p>{language.t("pages.about.body")}</p>
  <ContinueLink />
</section>

<style>
  .about {
    display: grid;
    place-content: center;
    text-align: center;
    min-height: 100svh;
    padding-block: var(--navigation-clearance);
    gap: 24px;
  }

  .about h1 {
    line-height: 1;
  }

  .about p {
    margin-top: -12px;
  }
</style>
