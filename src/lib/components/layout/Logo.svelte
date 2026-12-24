<script lang="ts">
  import { asset } from "$app/paths";

  interface Props {
    size?: number;
    color?: string;
  }

  let { size = 24, color = "var(--foreground)" }: Props = $props();
</script>

<div
  class="logo"
  style:--logo-size={`${size}px`}
  style:--logo-color={color}
  style:--logo-url={`url("${asset("icons/liquid-ring.svg")}")`}
></div>

<style>
  .logo {
    width: var(--logo-size);
    height: var(--logo-size);
    flex-shrink: 0;
    background-color: var(--logo-color);
    mask: var(--logo-url) center / contain no-repeat;
  }
</style>
