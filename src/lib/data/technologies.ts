export type Technology = {
	name: string;
	icon?: string;
	color?: string;
};

/* Frontend */

const flutter: Technology = {
	name: 'Flutter',
	icon: '/icons/tech/flutter.svg',
	color: '#02569b'
};

const dart: Technology = {
	name: 'Dart'
};

const riverpod: Technology = {
	name: 'Riverpod'
};

const bloc: Technology = {
	name: 'Bloc'
};

const getx: Technology = {
	name: 'GetX'
};

const mapbox: Technology = {
	name: 'Mapbox'
};

/* Backend */

const nestjs: Technology = {
	name: 'NestJS',
	icon: '/icons/tech/nestjs.svg',
	color: '#e0234e'
};

const typescript: Technology = {
	name: 'TypeScript'
};

const typeorm: Technology = {
	name: 'TypeORM'
};

const supabase: Technology = {
	name: 'Supabase',
	icon: '/icons/tech/supabase.svg',
	color: '#18794e'
};

const firebase: Technology = {
	name: 'Firebase',
	icon: '/icons/tech/firebase.svg',
	color: '#dd2c00'
};

/* Database */

const postgresql: Technology = {
	name: 'PostgreSQL',
	icon: '/icons/tech/postgresql.svg',
	color: '#4169e1'
};

const firestore: Technology = {
	name: 'Cloud Firestore',
	icon: '/icons/tech/firestore.svg',
	color: '#a65d00'
};

const redis: Technology = {
	name: 'Redis'
};

const hive: Technology = {
	name: 'Hive'
};

/* Infrastructure */

const docker: Technology = {
	name: 'Docker',
	icon: '/icons/tech/docker.svg',
	color: '#1675b6'
};

const nginx: Technology = {
	name: 'Nginx'
};

const githubActions: Technology = {
	name: 'GitHub Actions'
};

export const technologies = {
	flutter,
	dart,
	riverpod,
	bloc,
	getx,
	mapbox,

	nestjs,
	typescript,
	typeorm,
	supabase,
	firebase,

	postgresql,
	firestore,
	redis,
	hive,

	docker,
	nginx,
	githubActions
};
