<script lang="ts">
  import { getLanguage } from "#lib/i18n.svelte.ts";
  import { page } from "$app/state";
  import { nextNavigationItem } from "#lib/navigation.ts";

  const language = getLanguage();
  const next = $derived(nextNavigationItem(page.url.pathname));
</script>

{#if next}
  <a href={language.href(next.href)} class="liquid-button">
    <span>Continue</span>
  </a>
{/if}
