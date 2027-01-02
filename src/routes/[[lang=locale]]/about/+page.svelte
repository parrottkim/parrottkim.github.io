<script lang="ts">
  import { interestImage } from "#lib/bootstrap/assets.ts";
  import { getLanguage } from "#lib/i18n.svelte.ts";

  const language = getLanguage();
  const about = $derived(language.text.pages.about);
</script>

<div class="page-section" data-scene="about">
  <section class="about-layout">
    <h1 data-scene-text class="text-eyebrow">{about.about.heading}</h1>
    <p data-scene-text class="about-body">{about.about.body}</p>
  </section>

  <section class="about-layout">
    <h2 data-scene-text class="text-eyebrow">{about.experience.heading}</h2>
    <ol class="experience-list">
      {#each about.experience.items as { id, role, company, period } (id)}
        <li class="experience-item">
          <h3 data-scene-text>{role}</h3>
          <span data-scene-text>@ {company}</span>
          <span data-scene-text class="period">{period}</span>
        </li>
      {/each}
    </ol>
  </section>

  <section class="about-layout">
    <h2 data-scene-text class="text-eyebrow">{about.interests.heading}</h2>
    <ul class="interest-list">
      {#each about.interests.items as { image, interest, description } (image)}
        <li class="interest-item">
          <img data-scene-image="static" src={interestImage(image)} alt="" />
          <div class="interest-content">
            <h3 data-scene-text>{interest}</h3>
            <p data-scene-text>{description}</p>
          </div>
        </li>
      {/each}
    </ul>
  </section>
</div>

<style>
  .about-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 3fr);
    align-items: start;
    text-align: left;
    gap: 64px;
  }

  .text-eyebrow {
    font-weight: 500;
  }

  h3 {
    font-size: var(--font-size-h5);
  }

  .about-body {
    max-width: 60ch;
    font-size: var(--font-size-h4);
    font-weight: 650;
    letter-spacing: var(--type-heading-tracking);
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
    gap: 4px 24px;
    align-items: baseline;
  }

  .experience-item > span {
    color: var(--muted);
    font-size: var(--font-size-label);
  }

  .period {
    grid-column: 2;
    grid-row: 1;
    justify-self: end;
    font-variant-numeric: tabular-nums;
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
    width: 100%;
    min-height: 12rem;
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
    filter: brightness(0.35);
    z-index: -1;
  }

  .interest-content {
    display: grid;
    justify-items: start;
    gap: 8px;
    padding: 24px;
    color: white;
    word-break: keep-all;
    text-wrap: pretty;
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

    .period {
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
