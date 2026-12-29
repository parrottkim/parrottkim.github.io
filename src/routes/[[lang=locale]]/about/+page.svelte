<script lang="ts">
  import { asset } from "$app/paths";
  import { interests } from "#lib/bootstrap/assets.ts";
  import { getLanguage } from "#lib/i18n.svelte.ts";

  const language = getLanguage();
  const about = $derived(language.text.pages.about);
  const experience = [
    { id: "dan-tech-2024", period: "2024.06 ~" },
    { id: "safejibsa", period: "2023.07 ~ 2024.04" },
    { id: "humilylab", period: "2022.07 ~ 2023.04" },
    { id: "dan-tech-2020", period: "2020.02 ~ 2022.07" },
  ] as const;
</script>

<section class="page-section" data-scene="about">
  <div class="about-layout">
    <span data-scene-text class="text-eyebrow">
      {about.about.heading}
    </span>

    <h4 data-scene-text class="about-body">
      {about.about.body}
    </h4>
  </div>

  <div class="about-layout">
    <span data-scene-text class="text-eyebrow">
      {about.experience.heading}
    </span>

    <div class="experience-list">
      {#each experience as { id, period } (id)}
        <div class="experience-item">
          <h5 data-scene-text>{about.experience.items[id].role}</h5>
          <span data-scene-text>@ {about.experience.items[id].company}</span>
          <span data-scene-text>{period}</span>
        </div>
      {/each}
    </div>
  </div>

  <div class="about-layout">
    <span data-scene-text class="text-eyebrow">
      {about.interests.heading}
    </span>

    <div class="interest-list">
      {#each interests as { key, path } (key)}
        <div class="interest-item">
          <img data-scene-image="static" src={asset(path)} alt="" />

          <div class="interest-content">
            <h5 data-scene-text>{about.interests.items[key].interest}</h5>
            <p data-scene-text>{about.interests.items[key].description}</p>
          </div>
        </div>
      {/each}
    </div>
  </div>
</section>

<style>
  .about-layout {
    display: grid;
    place-content: safe center;
    justify-items: center;
    padding-block: calc(var(--navigation-clearance) + 32px);
    gap: 64px;
  }

  .about-body {
    max-width: 28em;
    line-height: var(--type-body-leading);
    word-break: keep-all;
    text-wrap: pretty;
  }

  .experience-list {
    display: grid;
    gap: 32px;
  }

  .experience-item {
    display: grid;
    justify-items: center;
    gap: 4px;
  }

  .experience-item > span {
    color: var(--muted);
    font-size: var(--font-size-label);
  }

  .interest-list {
    display: grid;
    width: 100%;
    gap: 24px;
  }

  .interest-item {
    position: relative;
    display: grid;
    place-items: center;
    aspect-ratio: 16 / 9;
    overflow: hidden;
    border-radius: 24px;
    isolation: isolate;
  }

  .interest-item img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    border-radius: inherit;
    z-index: -1;
  }

  .interest-content {
    display: grid;
    justify-items: center;
    gap: 8px;
    padding: 24px;
    color: white;
  }
</style>
