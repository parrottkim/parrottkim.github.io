import { createContext } from 'svelte';
import type { Readable } from 'svelte/store';

export type Locale = 'ko' | 'en';

export const [getLocale, setLocale] = createContext<Readable<Locale>>();

export function resolveLocale(languages: readonly string[]): Locale {
	for (const language of languages) {
		const primary = language.toLowerCase().split('-')[0];
		if (primary === 'ko' || primary === 'en') return primary;
	}
	return 'ko';
}

export const copy = {
	ko: {
		siteTitle: '김현진 | Software Engineer',
		siteDescription: '소프트웨어 엔지니어 김현진의 포트폴리오',
		hero: ['모든 아이디어의 시작부터', '사용자에게 닿는 순간까지'],
		intro: ['좋은 경험을 만드는,', '이유를 담은 디자인.'],
		aboutGreeting: '안녕하세요, 김현진입니다.',
		aboutBody:
			'저는 사용자의 입장에서 문제를 바라보고, 누구나 직관적이고 편리하게 사용할 수 있는 서비스를 구현합니다.',
		caseStudy: '케이스 스터디',
		viewCaseStudy: '케이스 스터디 보기',
		projectProgress: '프로젝트 탐색 진행률',
		deviceMockup: '아이폰 목업',
		projectScreen: (title: string) => title + ' 모바일 화면',
		constructionNotice: '사이트 공사 중입니다.'
	},
	en: {
		siteTitle: 'Hyunjin Kim | Software Engineer',
		siteDescription: 'The portfolio of Hyunjin Kim, software engineer.',
		hero: ['From the first idea', 'to the people who use it'],
		intro: ['Better experiences', 'by design.'],
		aboutGreeting: 'Hi, I’m Hyunjin Kim.',
		aboutBody:
			'I build intuitive, accessible services by looking at problems from the user’s perspective.',
		caseStudy: 'Case Study',
		viewCaseStudy: 'View case study',
		projectProgress: 'Project browsing progress',
		deviceMockup: 'iPhone mockup',
		projectScreen: (title: string) => title + ' mobile screen',
		constructionNotice: 'This site is under construction.'
	}
} as const;
