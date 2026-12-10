import { error } from '@sveltejs/kit';
import type { EntryGenerator, PageLoad } from './$types';
import { findProject, projects } from '#lib/data/projects.ts';

export const trailingSlash = 'always';
export const entries: EntryGenerator = () => projects.map(({ slug }) => ({ slug }));

export const load: PageLoad = ({ params }) => {
	const project = findProject(params.slug);

	if (!project) {
		error(404, 'Project not found');
	}

	return { project };
};
