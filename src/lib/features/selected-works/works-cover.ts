import type { gsap } from 'gsap';

const TRAIL_ARRIVAL_BEATS = [0, 0.027, 0.12, 0.145, 0.18, 0.294, 0.31, 0.368, 0.423, 0.49, 0.55];
const TRAIL_ARRIVAL_DEADLINE = 1.52;
const TRAIL_EXIT_BEATS = [0, 0.019, 0.061, 0.069, 0.109, 0.13, 0.138, 0.176, 0.183, 0.207, 0.23];
const TRAIL_HEAD_FADE_IN_DURATION = 0.12;

export const coverTrails = [
	{
		d: 'M-100 210C235 253 423 299 668 257S1019 112 1276 140S1552 207 1700 201',
		width: 1.2,
		opacity: 0.68
	},
	{
		d: 'M-100 518C220 517 421 580 694 523S1039 339 1275 380S1534 474 1700 457',
		width: 1.7,
		opacity: 0.8
	},
	{
		d: 'M-100 707C215 656 468 767 722 701S1049 533 1299 590S1537 683 1700 671',
		width: 1.7,
		opacity: 0.8
	},
	{
		d: 'M-100 154C206 204 411 265 650 221S1017 78 1288 107S1578 173 1700 180',
		width: 0.7,
		opacity: 0.4
	},
	{
		d: 'M-100 804C259 715 474 812 755 734S1078 617 1311 669S1537 741 1700 721',
		width: 1.2,
		opacity: 0.61
	},
	{
		d: 'M-100 187C222 237 417 284 656 241S1011 104 1275 128S1558 194 1700 195',
		width: 0.7,
		opacity: 0.44
	},
	{
		d: 'M-100 506C225 508 414 572 689 515S1036 326 1270 368S1527 466 1700 451',
		width: 1.0,
		opacity: 0.62
	},
	{
		d: 'M-100 547C201 528 424 604 700 532S1051 370 1281 405S1546 491 1700 472',
		width: 0.7,
		opacity: 0.41
	},
	{
		d: 'M-100 685C208 637 466 742 711 680S1035 507 1288 559S1517 659 1700 650',
		width: 0.7,
		opacity: 0.43
	},
	{
		d: 'M-100 733C211 677 463 781 725 713S1049 548 1302 609S1533 692 1700 685',
		width: 0.7,
		opacity: 0.35
	},
	{
		d: 'M-100 843C261 759 479 859 771 770S1081 654 1314 704S1533 777 1700 748',
		width: 0.7,
		opacity: 0.4
	}
];

type CoverElements = {
	cover: HTMLDivElement;
	coverBackground: HTMLDivElement;
	coverWaves: SVGSVGElement;
};

/** Align the SVG mask with the same letter spacing and baseline as the first row. */
export function measureCoverTypography(coverType: HTMLDivElement) {
	for (const art of coverType.querySelectorAll<SVGSVGElement>('[data-cover-outline]')) {
		const line = art.parentElement;
		const baseline = line?.querySelector<HTMLElement>('[data-cover-baseline]');
		if (!line || !baseline) continue;
		const rect = art.getBoundingClientRect();
		if (!rect.width || !rect.height) continue;
		const y = baseline.getBoundingClientRect().top - rect.top;
		const positions = Array.from(
			line.querySelectorAll<HTMLElement>('[data-cover-layout]'),
			(span) => span.getBoundingClientRect().left - rect.left
		);
		for (const glyph of art.querySelectorAll<SVGTextElement>('[data-cover-glyph]')) {
			const x = positions[Number(glyph.dataset.coverGlyph)];
			if (x === undefined) continue;
			glyph.setAttribute('x', String(x));
			glyph.setAttribute('y', String(y));
		}
	}
}

function shuffleTrailGroups(coverWaves: SVGSVGElement) {
	const groups = Array.from(coverWaves.querySelectorAll('[data-cover-trail]'));
	// Assign each trail a beat once so reversing retraces the same order.
	for (let index = groups.length - 1; index > 0; index--) {
		const other = Math.floor(Math.random() * (index + 1));
		[groups[index], groups[other]] = [groups[other], groups[index]];
	}
	return groups;
}

function addTrailHeadVisibility(
	timeline: gsap.core.Timeline,
	head: SVGPathElement,
	start: number,
	duration: number
) {
	timeline
		.fromTo(
			head,
			{ attr: { opacity: 0 } },
			{
				attr: { opacity: 1 },
				duration: TRAIL_HEAD_FADE_IN_DURATION,
				ease: 'none',
				immediateRender: false
			},
			start
		)
		.set(head, { attr: { opacity: 0 } }, start + duration);
}

export function addCoverExit(
	timeline: gsap.core.Timeline,
	{ cover, coverBackground, coverWaves }: CoverElements
) {
	// The bright head travels with the cut, erasing each trail from its origin.
	shuffleTrailGroups(coverWaves).forEach((group, index) => {
		const [trail, head] = group.querySelectorAll('path');
		const start = 0.22 + 2 * TRAIL_EXIT_BEATS[Math.min(index, TRAIL_EXIT_BEATS.length - 1)];
		const duration = 0.64 + Math.random() * 0.16;

		timeline
			.fromTo(
				trail,
				{ attr: { 'stroke-dashoffset': 0 } },
				{
					attr: { 'stroke-dashoffset': -100 },
					duration,
					ease: 'sine.inOut',
					immediateRender: false
				},
				start
			)
			.fromTo(
				head,
				{ attr: { 'stroke-dashoffset': 3.8 } },
				{
					attr: { 'stroke-dashoffset': -100 },
					duration,
					ease: 'sine.inOut',
					immediateRender: false
				},
				start
			);
		addTrailHeadVisibility(timeline, head, start, duration);
	});

	return timeline
		.fromTo(
			coverBackground,
			{ opacity: 1 },
			{ opacity: 0, duration: 1.13, ease: 'sine.inOut', immediateRender: false },
			0.45
		)
		.fromTo(
			cover,
			{ autoAlpha: 1 },
			{ autoAlpha: 0, duration: 0.24, ease: 'sine.inOut', immediateRender: false },
			1.48
		);
}

export function addCoverTypographyExit(timeline: gsap.core.Timeline, coverType: HTMLDivElement) {
	return timeline.fromTo(
		coverType,
		{ opacity: 1, yPercent: 0 },
		{ opacity: 0, yPercent: -12, duration: 0.46, ease: 'sine.inOut', immediateRender: false }
	);
}

export function addCoverWavesArrival(timeline: gsap.core.Timeline, { coverWaves }: CoverElements) {
	shuffleTrailGroups(coverWaves).forEach((group, index) => {
		const [trail, head] = group.querySelectorAll('path');
		const delay = TRAIL_ARRIVAL_BEATS[Math.min(index, TRAIL_ARRIVAL_BEATS.length - 1)];

		const duration = Math.min(0.72 + Math.random() * 0.37, TRAIL_ARRIVAL_DEADLINE - delay);

		timeline
			.to(trail, { attr: { 'stroke-dashoffset': 0 }, duration, ease: 'none' }, delay)
			.to(head, { attr: { 'stroke-dashoffset': -100 }, duration, ease: 'none' }, delay);
		addTrailHeadVisibility(timeline, head, delay, duration);
	});

	return timeline;
}

export function addProjectPhoneDrawing(
	timeline: gsap.core.Timeline,
	reveal: { progress: number },
	start: number,
	duration: number
) {
	return timeline.fromTo(
		reveal,
		{ progress: 0 },
		{ progress: 1, duration, ease: 'sine.inOut' },
		start
	);
}

export function addCoverTypographyArrival(
	timeline: gsap.core.Timeline,
	coverType: HTMLDivElement,
	titleStart: number
) {
	const lines = coverType.querySelectorAll<HTMLElement>('[data-cover-line]');
	lines.forEach((line, row) => {
		const chars = line.querySelectorAll<HTMLElement>('[data-cover-layout]');
		chars.forEach((char, index) => {
			if (!char.textContent?.trim()) return;
			const glyphs = Array.from(
				line.querySelectorAll<HTMLElement | SVGTextElement>(`[data-cover-glyph="${index}"]`)
			);
			const delay = ((index * 7 + row * 3) % chars.length) * 0.014;
			const start = titleStart + row * 0.16 + delay;
			timeline
				.fromTo(
					glyphs,
					{ opacity: 0 },
					{ opacity: 1, duration: 0.045, ease: 'none', immediateRender: false },
					start
				)
				.to(glyphs, { opacity: 0.2, duration: 0.055, ease: 'none' }, start + 0.045)
				.to(glyphs, { opacity: 1, duration: 0.08, ease: 'none' }, start + 0.1);
		});
	});

	return timeline;
}
