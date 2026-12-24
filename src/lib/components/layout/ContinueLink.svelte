<script lang="ts">
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { nextNavigationItem } from "#lib/navigation.ts";

  const next = $derived(nextNavigationItem(page.route.id ?? page.url.pathname));
</script>

{#if next}
  <a href={resolve(next.href)} class="liquid-button">
    <span>Continue</span>
  </a>
{/if}
