type Project = {
	title: string;
	stack: {
		frontend?: string[];
		backend?: string[];
		database?: string[];
		infrastructure?: string[];
	};
	year: string;
	screen: string;
	details: string;
	gallery?: { image: string; label: string }[];
};

export const projects: Project[] = [
	{
		title: 'Taskflow',
		stack: {
			frontend: ['Flutter', 'Dart', 'Riverpod'],
			backend: ['NestJS', 'TypeScript', 'TypeORM'],
			database: ['PostgreSQL', 'Redis'],
			infrastructure: ['Docker', 'Nginx', 'GitHub Actions']
		},
		year: '2025',
		screen: '/images/works/taskflow/mobile.png',
		details:
			'팀의 프로젝트 시작부터 종료까지 진행 상황을 파악하고, 프로젝트 수행에 필요한 주요 업무와 자료를 한곳에서 관리할 수 있는 업무 플랫폼입니다.',
		gallery: [
			{ image: '/images/works/taskflow/web.png', label: '데스크톱' },
			{ image: '/images/works/taskflow/tablet.png', label: '태블릿' }
		]
	},
	{
		title: '안전집사',
		stack: { frontend: ['Flutter'] },
		year: '2023',
		screen: '/images/works/safejibsa/mobile.png',
		details:
			'안전한 주거 계약을 위해 매물 안전도 분석부터 방문 예약, 계약 검증까지 지원하는 부동산 플랫폼.'
	},
	{
		title: 'Wena',
		stack: { frontend: ['Flutter'] },
		year: '2022',
		screen: '/images/works/wena/mobile.png',
		details: '새로운 만남을 시작하고 싶은 사람들을 위한 커뮤니티.'
	},
	{
		title: '나누미',
		stack: { frontend: ['Flutter'] },
		year: '2023',
		screen: '/images/works/nanumi/mobile.png',
		details: '주요 활동과 활동 국가 별로 한눈에 보는 기부단체.'
	},
	{
		title: 'Heum',
		stack: {
			frontend: ['Flutter'],
			backend: ['Supabase'],
			database: ['PostgreSQL']
		},
		year: 'TBD',
		screen: '/images/works/heum/mobile.png',
		details:
			'건물과 지형을 입체로 보여주고, 장소 유형을 아이콘으로 표시해 주변 시설을 지도에서 찾을 수 있습니다.'
	}
];

export type PhonePose = { angle: number; lean: number; pitch: number; pullback: number };

export const FRONT_PHONE_POSE: PhonePose = { angle: 0, lean: 0, pitch: 0, pullback: 0 };

export function getProjectIndex(progress: number) {
	const clamped = Math.min(Math.max(progress, 0), 1);
	return Math.min(Math.floor(clamped * projects.length), projects.length - 1);
}

export function getProjectProgress(progress: number, enteredAt: number, index: number) {
	// The first project shares its resting scale with the end of the cover reveal.
	const distance = index === 0 ? Math.max(0, progress) : Math.abs(progress - enteredAt);
	return Math.min(1, distance * projects.length);
}

export function getProjectPullback(progress: number, enteredAt: number, index: number) {
	return -0.085 * getProjectProgress(progress, enteredAt, index);
}

export function getFeaturedStack(stack: Project['stack']) {
	return Object.values(stack).flatMap((technologies) => technologies.slice(0, 1));
}
