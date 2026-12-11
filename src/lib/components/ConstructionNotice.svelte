<script lang="ts">
	import { copy, getLocale } from '#lib/locale.ts';
	import { observeNoticeHeight } from '#lib/scroll/scroll.ts';

	let { siteWide = false } = $props();
	const locale = getLocale();
	const text = $derived(copy[$locale]);
</script>

<div class="construction-notice" {@attach siteWide ? observeNoticeHeight : undefined}>
	<span class="construction-icon" aria-hidden="true">
		<svg viewBox="0 0 32 28" fill="none">
			<path
				d="M13.5 5 Q16 1 18.5 5
				   L28.4 22 Q30.8 26 26.2 26
				   H5.8 Q1.2 26 3.6 22 Z"
				stroke="currentColor"
				stroke-width="1.75"
				stroke-linejoin="round"
			/>
		</svg>
	</span>

	<span>{text.constructionNotice}</span>
</div>

<style>
	.construction-notice {
		position: sticky;
		inset-block-start: 0;
		z-index: 100;
		pointer-events: none;
		display: flex;
		justify-content: center;
		align-items: center;
		gap: 0.5rem;
		padding: 0.75rem var(--page-gutter);
		border-block-end: 1px solid currentColor;
		background: #f9d923;
		color: #181818;
		font-family: var(--font-mono);
		font-size: var(--font-size-caption);
		letter-spacing: 0;
	}

	.construction-icon {
		position: relative;
		flex-shrink: 0;
		inline-size: 1.75em;
		aspect-ratio: 32 / 28;
	}

	.construction-icon svg {
		display: block;
		inline-size: 100%;
		block-size: 100%;
	}

	.construction-icon::after {
		content: '';
		position: absolute;
		inset-inline-start: 50%;
		inset-block-start: 60%;
		inline-size: 37.5%;
		aspect-ratio: 1;
		translate: -50% -50%;
		background: currentColor;
		mask: url('/icons/person-digging.svg') center / contain no-repeat;
	}
</style>
