<script lang="ts">
  import { ringPath } from "#lib/assets/liquid-ring.ts";

  let { size = 24 }: { size?: number } = $props();
</script>

<svg class="logo" width={size} height={size} viewBox="0 0 1024 1024" aria-hidden="true">
  <path fill="currentColor" fill-rule="evenodd" d={ringPath} />
</svg>

<style>
  .logo {
    display: block;
    flex-shrink: 0;
  }
</style>
