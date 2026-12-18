import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ locals, request }) => {
	if (locals.auth) {
		try {
			await locals.auth.api.signOut({ headers: request.headers });
		} catch {
			// Session may already be gone; still send the user back to login.
		}
	}
	redirect(303, '/login');
};
