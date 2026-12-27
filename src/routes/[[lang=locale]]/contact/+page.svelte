<script lang="ts">
  import ContinueLink from "#lib/components/layout/ContinueLink.svelte";
</script>

<section class="contact" data-transition-frame>
  <h1>Contact</h1>
  <p>Converge — Incoming Page</p>
  <ContinueLink />
</section>

<style>
  .contact {
    display: grid;
    place-content: center;
    text-align: center;
    min-height: 100svh;
    padding-block: var(--navigation-clearance);
    gap: 24px;
  }

  .contact h1 {
    line-height: 1;
  }

  .contact p {
    margin-top: -12px;
  }
</style>
