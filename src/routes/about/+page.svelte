<script lang="ts">
  import ContinueLink from "#lib/components/layout/ContinueLink.svelte";
</script>

<section class="about" data-transition-frame>
  <h1>ABOUT</h1>
  <p>Converge — Incoming Page</p>
  <ContinueLink />
</section>

<style>
  .about {
    display: grid;
    place-content: center;
    text-align: center;
    min-height: 100svh;
    gap: 24px;
  }

  .about h1 {
    line-height: 1;
  }

  .about p {
    margin-top: -12px;
  }
</style>
