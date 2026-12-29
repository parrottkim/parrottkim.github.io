<script lang="ts">
  import { press } from "#lib/effects/ui/press.ts";
  import { getLanguage } from "#lib/i18n.svelte.ts";
  import { nextNavigationItem } from "#lib/navigation.ts";

  const language = getLanguage();
  const nextPage = nextNavigationItem("/contact")!;
</script>

<section class="page-section" data-scene="contact">
  <h1 data-scene-text>{language.text.pages.contact.heading}</h1>
  <p data-scene-text>{language.text.pages.contact.body}</p>
  <a {@attach press} href={language.href(nextPage.href)} class="liquid-button">
    <span data-scene-text>Continue</span>
  </a>
</section>
