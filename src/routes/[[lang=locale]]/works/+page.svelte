<script lang="ts">
  import ContinueLink from "#lib/components/layout/ContinueLink.svelte";
</script>

<section class="works" data-transition-frame>
  <h1>Works</h1>
  <p>Converge — Incoming Page</p>
  <ContinueLink />
</section>

<style>
  .works {
    display: grid;
    place-content: center;
    text-align: center;
    min-height: 100svh;
    padding-block: var(--navigation-clearance);
    gap: 24px;
  }

  .works h1 {
    line-height: 1;
  }

  .works p {
    margin-top: -12px;
  }
</style>
