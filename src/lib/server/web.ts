import { fail } from '@sveltejs/kit';
import { getEnv } from '#lib/server/cf-env.ts';
import { getDb, type Db } from '#lib/server/db/index.ts';
import type { profiles } from '#lib/server/db/schema.ts';
import { LedgerError } from '#lib/server/services/ledger.ts';
import { TransitionError } from '#lib/domain/state-machine.ts';
import { ServiceError, type Actor } from '#lib/server/services/types.ts';

export type ProfileRow = typeof profiles.$inferSelect;

export function appDb(): Db {
	return getDb(getEnv().DB);
}

/** Build a service actor from the signed-in staff profile and request metadata. */
export function actorFrom(profile: ProfileRow, request: Request): Actor {
	return {
		id: profile.id,
		name: profile.displayName,
		role: profile.role,
		branchId: profile.branchId,
		courierId: profile.courierId,
		merchantId: profile.merchantId,
		// What the request actually carried, and nothing when it carried nothing: an audit row that
		// invents an origin is worse than one that says it does not know.
		device: request.headers.get('user-agent') ?? '',
		ip:
			request.headers.get('cf-connecting-ip') ??
			request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
			''
	};
}

/** Convert thrown domain/service errors into a SvelteKit action failure payload. */
export function failFromError(err: unknown, fallbackStatus = 400): ReturnType<typeof fail> {
	if (err instanceof TransitionError) {
		return fail(409, {
			error: err.message,
			code: err.code,
			allowed: err.allowed,
			from: err.from,
			to: err.to
		});
	}
	if (err instanceof ServiceError) {
		return fail(err.status, { error: err.message, code: err.code, ...err.extra });
	}
	if (err instanceof LedgerError) {
		return fail(err.status, { error: err.message, code: err.code });
	}
	console.error(err);
	return fail(fallbackStatus, { error: 'حدث خطأ غير متوقع. أعد المحاولة.' });
}

export function str(form: FormData, key: string, fallback = ''): string {
	const value = form.get(key);
	return typeof value === 'string' ? value.trim() : fallback;
}

export function num(form: FormData, key: string, fallback = 0): number {
	const raw = str(form, key);
	if (!raw) return fallback;
	const n = Number(raw);
	return Number.isFinite(n) ? n : fallback;
}

export function int(form: FormData, key: string, fallback = 0): number {
	return Math.trunc(num(form, key, fallback));
}
