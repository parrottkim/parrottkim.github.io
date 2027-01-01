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
    grid-template-columns: minmax(0, 1fr) minmax(0, 3fr);
    align-items: start;
    text-align: left;
    gap: 64px;
  }

  .about-body {
    line-height: var(--type-body-leading);
    word-break: keep-all;
    text-wrap: pretty;
  }

  .experience-list {
    display: grid;
    gap: 64px;
  }

  .experience-item {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    justify-items: start;
    gap: 4px;
  }

  .experience-item > span {
    color: var(--muted);
    font-size: var(--font-size-label);
  }

  .experience-item > span:last-child {
    grid-column: 2;
    grid-row: 1;
    justify-self: end;
  }

  .interest-list {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 24px;
  }

  .interest-item {
    position: relative;
    display: grid;
    align-items: end;
    aspect-ratio: 4 / 3;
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
    justify-items: start;
    gap: 8px;
    padding: 24px;
    color: white;
  }

  @media (max-width: 1280px) {
    .about-layout {
      grid-template-columns: minmax(0, 1fr) minmax(0, 4fr);
      gap: 32px;
    }

    .experience-list {
      gap: 48px;
    }

    .interest-list {
      gap: 16px;
    }

    .interest-content {
      padding: 16px;
    }
  }

  @media (max-width: 1024px) {
    .about-layout {
      grid-template-columns: minmax(0, 1fr);
    }

    .interest-item {
      aspect-ratio: 3 / 4;
    }
  }

  @media (max-width: 768px) {
    .about-layout {
      gap: 24px;
    }

    .experience-list {
      gap: 32px;
    }

    .experience-item {
      grid-template-columns: minmax(0, 1fr);
    }

    .experience-item > span:last-child {
      grid-area: auto;
      justify-self: auto;
    }

    .interest-list {
      grid-template-columns: minmax(0, 1fr);
    }

    .interest-item {
      aspect-ratio: 16 / 9;
    }

    .interest-content {
      padding: 24px;
    }
  }
</style>
