<script lang="ts">
  import Logo from "./Logo.svelte";
</script>

<header class="liquid-header">
  <div class="content">
    <Logo />
    <h6>HYUNJIN KIM.</h6>
  </div>
</header>

<style>
  .liquid-header {
    position: relative;
    width: fit-content;
    flex: none;
    padding-block: 12px;
    padding-inline: 20px 28px;
    pointer-events: auto;
  }

  .content {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  @media (max-width: 680px) {
    .liquid-header {
      padding: 12px;
    }
    h6 {
      display: none;
    }
  }
</style>
