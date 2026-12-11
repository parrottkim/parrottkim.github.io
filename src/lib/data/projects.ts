import type { Locale } from '#lib/locale.ts';
import { technologies, type Technology } from './technologies';

export type Project = {
	slug: string;
	number: string;
	title: string;
	stack: {
		frontend?: Technology[];
		backend?: Technology[];
		database?: Technology[];
		infrastructure?: Technology[];
	};
	year: string;
	role?: string;
	screen: string;
	details: string;
	english: { title?: string; details: string };
};

const catalog: Omit<Project, 'number'>[] = [
	{
		slug: 'taskflow',
		title: 'Taskflow',
		stack: {
			frontend: [technologies.flutter, technologies.dart, technologies.riverpod],
			backend: [technologies.nestjs, technologies.typescript, technologies.typeorm],
			database: [technologies.postgresql, technologies.redis],
			infrastructure: [technologies.docker, technologies.nginx, technologies.githubActions]
		},
		year: '2025',
		screen: '/images/works/taskflow/mobile.png',
		english: {
			details:
				'A workspace for tracking team projects from start to finish and managing tasks and materials in one place.'
		},
		details:
			'팀의 프로젝트 시작부터 종료까지 진행 상황을 파악하고, 프로젝트 수행에 필요한 주요 업무와 자료를 한곳에서 관리할 수 있는 업무 플랫폼입니다.'
	},
	{
		slug: 'safejibsa',
		title: '안전집사',
		stack: {
			frontend: [technologies.flutter, technologies.dart, technologies.bloc]
		},
		year: '2023',
		screen: '/images/works/safejibsa/mobile.png',
		english: {
			title: 'Safejibsa',
			details:
				'A real estate platform for safer rental agreements, from property risk checks to viewing bookings and contract reviews.'
		},
		details:
			'안전한 주거 계약을 위해 매물 안전도 분석부터 방문 예약, 계약 검증까지 지원하는 부동산 플랫폼.'
	},
	{
		slug: 'wena',
		title: 'Wena',
		stack: {
			frontend: [technologies.flutter, technologies.dart, technologies.riverpod, technologies.getx],
			backend: [technologies.firebase],
			database: [technologies.firestore]
		},
		year: '2022',
		screen: '/images/works/wena/mobile.png',
		english: {
			details: 'A community for people looking to meet someone new.'
		},
		details: '새로운 만남을 시작하고 싶은 사람들을 위한 커뮤니티.'
	},
	{
		slug: 'nanumi',
		title: '나누미',
		stack: {
			frontend: [technologies.flutter, technologies.dart, technologies.riverpod],
			backend: [technologies.firebase],
			database: [technologies.firestore, technologies.hive]
		},
		year: '2023',
		screen: '/images/works/nanumi/mobile.png',
		english: {
			title: 'Nanumi',
			details:
				'A directory for exploring charities by their work and the countries where they operate.'
		},
		details: '주요 활동과 활동 국가 별로 한눈에 보는 기부단체.'
	},
	{
		slug: 'heum',
		title: '헤엄',
		stack: {
			frontend: [
				technologies.flutter,
				technologies.dart,
				technologies.riverpod,
				technologies.mapbox
			],
			backend: [technologies.supabase, technologies.firebase],
			database: [technologies.postgresql]
		},
		year: 'TBD',
		screen: '/images/works/heum/mobile.png',
		english: {
			title: 'Heum',
			details:
				'A 3D map of buildings and terrain that uses icons to help people find nearby places by category.'
		},
		details:
			'건물과 지형을 입체로 보여주고, 장소 유형을 아이콘으로 표시해 주변 시설을 지도에서 찾을 수 있습니다.'
	}
];

export const projects: Project[] = catalog.map((project, index) => ({
	...project,
	number: String(index + 1).padStart(2, '0')
}));

export const projectTotal = String(projects.length).padStart(2, '0');

export function findProject(slug: string | undefined) {
	return projects.find((project) => project.slug === slug);
}

export function getProjectCopy(project: Project, locale: Locale) {
	if (locale === 'ko') return project;
	return { title: project.english.title ?? project.title, details: project.english.details };
}
