<script lang="ts">
  import Logo from "#lib/components/Logo.svelte";
</script>

<header class="liquid-header">
  <Logo />
  <span>HYUNJIN KIM.</span>
</header>

<style>
  .liquid-header {
    color: var(--glass-header-label);
    position: relative;
    width: fit-content;
    flex: none;
    padding-block: 12px;
    padding-inline: 20px 28px;
    pointer-events: auto;
    display: flex;
    align-items: center;
    gap: 12px;
  }

  span {
    font-size: var(--font-size-h6);
    font-weight: 650;
    line-height: var(--type-heading-leading);
    letter-spacing: var(--type-heading-tracking);
  }

  @media (max-width: 680px) {
    .liquid-header {
      padding: 12px;
    }
    span {
      display: none;
    }
  }
</style>
