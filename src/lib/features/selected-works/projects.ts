type Project = {
	title: string;
	screen: string;
	description: string;
	details: string;
	gallery?: { image: string; label: string }[];
};

export const projects: Project[] = [
	{
		title: '심야 마피아',
		screen: '/images/works/mafia-party/mobile.png',
		description: '사회자 없이 각자의 휴대폰으로 즐기는 브라우저 마피아 게임.',
		details:
			'방을 만들거나 초대받은 방에 들어가 각자의 화면에서 비공개로 역할을 확인하고 투표합니다.',
		gallery: [
			{ image: '/images/works/mafia-party/web.png', label: '데스크톱' },
			{ image: '/images/works/mafia-party/tablet.png', label: '태블릿' }
		]
	},
	{
		title: '차량 진단',
		screen: '/images/works/repair/mobile.png',
		description: '차량의 주요 제어기와 센서의 상태를 모바일에서 확인하는 진단 화면.',
		details:
			'제어기·센서·차량 정보로 구분하고, 진단 결과를 전체·정상·이상 상태로 나눠 확인할 수 있습니다.'
	},
	{
		title: '프로젝트 대시보드',
		screen: '/images/works/taskflow/mobile.png',
		description: '프로젝트 현황과 근무 일정을 한곳에서 살펴보는 업무 대시보드.',
		details:
			'프로젝트 진행 상태와 당일 일정을 한 화면에 모으고, 그 자리에서 새 프로젝트와 근무 일정을 등록할 수 있습니다.',
		gallery: [
			{ image: '/images/works/taskflow/web.png', label: '데스크톱' },
			{ image: '/images/works/taskflow/tablet.png', label: '태블릿' }
		]
	},
	{
		title: '키코딩',
		screen: '/images/works/keycoding/mobile.png',
		description: '차량의 스마트키 등록 단계를 안내하는 모바일 화면.',
		details:
			'차량 정보 확인부터 키 인식, 등록, 등록 개수 확인까지 단계별 진행 상태를 한 화면에서 확인할 수 있습니다.'
	},
	{
		title: '나누미',
		screen: '/images/works/nanumi/mobile.png',
		description: '활동 분야와 지역을 기준으로 단체를 살펴볼 수 있는 목록.',
		details:
			'목록에서 단체별 주요 활동과 활동 국가를 확인하고, 이름이나 좋아요 순서로 정렬해 비교할 수 있습니다.'
	},
	{
		title: 'Wena',
		screen: '/images/works/wena/mobile.png',
		description: '주제별 게시글을 읽고 반응할 수 있는 모바일 커뮤니티.',
		details:
			'주제와 인기글을 탭으로 구분하고, 각 글의 좋아요·댓글·조회수를 목록에서 확인할 수 있습니다.'
	},
	{
		title: 'Heum',
		screen: '/images/works/heum/mobile.png',
		description: '입체 지도에서 주변 장소를 살펴볼 수 있는 모바일 화면.',
		details:
			'건물과 지형을 입체로 보여주고, 장소 유형을 아이콘으로 표시해 주변 시설을 지도에서 찾을 수 있습니다.'
	}
];

export type PhonePose = { angle: number; lean: number; pitch: number; pullback: number };

export const FRONT_PHONE_POSE: PhonePose = { angle: 0, lean: 0, pitch: 0, pullback: 0 };

export function getProjectIndex(progress: number) {
	const clamped = Math.min(Math.max(progress, 0), 1);
	return Math.round(clamped * (projects.length - 1));
}

export function getProjectProgress(progress: number, enteredAt: number, index: number) {
	const last = projects.length - 1;
	const span = Math.min(last, index + 0.5) - Math.max(0, index - 0.5);
	const distance = Math.abs(progress - enteredAt) * last;
	return Math.min(1, distance / (span || 1));
}

export function getTitleFill(progress: number, index: number) {
	const last = projects.length - 1;
	const position = progress * last;

	const start = Math.max(0, index - 0.5);
	const end = Math.min(last, index + 0.5);

	return Math.min(1, Math.max(0, (position - start) / (end - start || 1)));
}
