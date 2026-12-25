import { fail, redirect } from '@sveltejs/kit';
import { dev } from '$app/env';
import { getEnv } from '#lib/server/cf-env.ts';
import { eq, sql } from 'drizzle-orm';
import { verifyPassword } from 'better-auth/crypto';
import { getRequestEvent } from '$app/server';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '#lib/server/db/index.ts';
import {
	account,
	loginChallenges,
	loginGuards,
	profiles,
	session as authSession,
	user
} from '#lib/server/db/schema.ts';
import {
	claimLoginAttempt,
	claimOtpVerification,
	rotateOtpChallenge
} from '#lib/server/services/login-guard.ts';
import { generateOtp, randomId } from '#lib/server/domain/ids.ts';
import { roleHome } from '#lib/server/domain/roles.ts';
import { shouldSeedDemoData } from '#lib/domain/bootstrap.ts';
import { recordAudit } from '#lib/server/services/audit.ts';
import type { Actor } from '#lib/server/services/types.ts';

const OTP_TTL_MS = 5 * 60_000;
const MAX_ATTEMPTS = 3;
const MAX_OTP_ATTEMPTS = 5;
const LOCK_MS = 15 * 60_000;
const CHALLENGE_COOKIE = 'login_challenge';
/** Local development only: never set in a deployment. */
/**
 * The code is shown on screen in dev and in the explicitly seeded demo deployment
 * (`SEED_DEMO_DATA=true`), which has no SMS/email delivery channel — without this the
 * demo login could never be completed. A real deployment leaves the flag unset and
 * the code is never displayed. Read lazily: touching the worker env at module
 * scope breaks prerendering.
 */
function devOtpVisible(): boolean {
	return dev || shouldSeedDemoData(getEnv().SEED_DEMO_DATA);
}

function formString(raw: FormDataEntryValue | null | undefined): string {
	return typeof raw === 'string' ? raw : '';
}

function cleanEmail(raw: FormDataEntryValue | null): string {
	return formString(raw).trim().toLowerCase();
}

function safeNext(raw: FormDataEntryValue | null): string | null {
	const value = formString(raw).trim();
	if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/login')) return null;
	return value;
}

function actorFrom(
	email: string,
	request: Request,
	profile?: { id: string; displayName: string; role: string; branchId: string | null }
): Actor {
	return {
		id: profile?.id ?? null,
		name: profile?.displayName ?? email,
		role: profile?.role ?? 'login',
		branchId: profile?.branchId ?? null,
		device: request.headers.get('user-agent') ?? '',
		ip: request.headers.get('cf-connecting-ip') ?? ''
	};
}

async function guardState(db: ReturnType<typeof getDb>, key: string) {
	const now = Date.now();
	const [guard] = await db.select().from(loginGuards).where(eq(loginGuards.email, key)).limit(1);
	if (guard?.lockedUntil && guard.lockedUntil > now) {
		return { lockedUntil: guard.lockedUntil, failedAttempts: guard.failedAttempts };
	}
	return {
		lockedUntil: null,
		failedAttempts: guard?.lockedUntil ? 0 : (guard?.failedAttempts ?? 0)
	};
}

async function resetGuard(db: ReturnType<typeof getDb>, key: string) {
	await db
		.insert(loginGuards)
		.values({ email: key, failedAttempts: 0, lockedUntil: null, updatedAt: Date.now() })
		.onConflictDoUpdate({
			target: loginGuards.email,
			set: { failedAttempts: 0, lockedUntil: null, updatedAt: Date.now() }
		});
}

function clientKey(getClientAddress: () => string): string {
	try {
		return getClientAddress();
	} catch {
		return 'unknown';
	}
}

/**
 * One counter per email, per client, per step. A counter shared across clients let one
 * person's typos lock the account for everyone, and the code step used to spend the
 * password's allowance instead of its own.
 */
function guardKey(identity: string, client: string, scope: 'password' | 'otp'): string {
	// Password scope keys on the submitted email; OTP scope keys on the challenge's
	// user id from the database, so editing the form email cannot mint a fresh counter.
	return `${identity}@${client}${scope === 'otp' ? '|otp' : ''}`;
}

async function credentialsValid(
	db: ReturnType<typeof getDb>,
	email: string,
	password: string
): Promise<{ ok: boolean; userId?: string }> {
	const [found] = await db.select().from(user).where(eq(user.email, email)).limit(1);
	if (!found) return { ok: false };
	const [acc] = await db
		.select()
		.from(account)
		.where(sql`${account.userId} = ${found.id} and ${account.providerId} = 'credential'`)
		.limit(1);
	if (!acc?.password) return { ok: false };
	const ok = await verifyPassword({ hash: acc.password, password });
	return { ok, userId: found.id };
}

function lockMessage(lockedUntil: number): string {
	const minutes = Math.max(1, Math.ceil((lockedUntil - Date.now()) / 60_000));
	return `الحساب مقفل مؤقتا بسبب محاولات فاشلة متكررة. أعد المحاولة بعد ${minutes} دقيقة.`;
}

async function signInWithBetterAuth(
	request: Request,
	email: string,
	password: string
): Promise<string> {
	const { locals } = getRequestEvent();
	if (!locals.auth) throw new Error('auth unavailable');
	const result = await locals.auth.api.signInEmail({
		body: { email, password },
		headers: request.headers
	});
	if (!result || !('user' in result) || !result.user || !result.token) {
		throw new Error('sign-in failed');
	}
	// Bind the challenge to the exact Better Auth session row, server-side. The
	// challenge cookie alone is never the proof (hooks checks this binding).
	const db = getDb(getEnv().DB);
	const [row] = await db
		.select({ id: authSession.id })
		.from(authSession)
		.where(eq(authSession.token, result.token))
		.limit(1);
	if (!row) throw new Error('sign-in session not found');
	return row.id;
}

async function currentAuthSessionId(request: Request): Promise<string | null> {
	const { locals } = getRequestEvent();
	if (!locals.auth) return null;
	try {
		const session = await locals.auth.api.getSession({ headers: request.headers });
		return session?.session.id ?? null;
	} catch {
		return null;
	}
}

/** Challenge from the cookie, or — if the cookie was deleted — from the bound session. */
async function resolveChallenge(
	db: ReturnType<typeof getDb>,
	cookies: { get: (name: string) => string | undefined },
	request: Request
) {
	const challengeId = cookies.get(CHALLENGE_COOKIE);
	if (challengeId) {
		const [row] = await db
			.select()
			.from(loginChallenges)
			.where(eq(loginChallenges.sessionId, challengeId))
			.limit(1);
		if (row) return row;
	}
	const authSessionId = await currentAuthSessionId(request);
	if (!authSessionId) return null;
	const [row] = await db
		.select()
		.from(loginChallenges)
		.where(eq(loginChallenges.authSessionId, authSessionId))
		.limit(1);
	return row ?? null;
}

export const load: PageServerLoad = async ({ cookies, url }) => {
	const db = getDb(getEnv().DB);
	// The code step lives in the database behind the challenge cookie, not in client state,
	// so it survives a plain POST, a reload and a navigation back to this page.
	const challengeId = cookies.get(CHALLENGE_COOKIE);
	let challenge: { email: string; expiresAt: number; code: string } | null = null;
	if (challengeId) {
		const [row] = await db
			.select({
				email: user.email,
				code: loginChallenges.code,
				expiresAt: loginChallenges.expiresAt,
				verifiedAt: loginChallenges.verifiedAt
			})
			.from(loginChallenges)
			.innerJoin(user, eq(user.id, loginChallenges.userId))
			.where(eq(loginChallenges.sessionId, challengeId))
			.limit(1);
		if (row && !row.verifiedAt && row.expiresAt > Date.now()) {
			challenge = {
				email: row.email,
				expiresAt: row.expiresAt,
				code: devOtpVisible() ? row.code : ''
			};
		}
	}
	return { challenge, next: safeNext(url.searchParams.get('next')) ?? '' };
};

export const actions: Actions = {
	// One-click demo: only in the seeded demo deployment, never a real one.
	demo: async ({ request, cookies }) => {
		if (!devOtpVisible()) return fail(403, { step: 'credentials' as const, error: 'الدخول التجريبي غير متاح.' });
		const email = 'dispatcher@wasl.delivery';
		const db = getDb(getEnv().DB);
		const [found] = await db.select().from(user).where(eq(user.email, email)).limit(1);
		if (!found) return fail(503, { step: 'credentials' as const, error: 'بيانات التجربة غير جاهزة بعد.' });
		let authSessionId: string;
		try { authSessionId = await signInWithBetterAuth(request, email, 'Alnour2026!'); }
		catch { return fail(503, { step: 'credentials' as const, error: 'بيانات التجربة غير جاهزة بعد.' }); }
		const now = Date.now();
		const challengeId = randomId('ch', 16);
		await db.insert(loginChallenges).values({ sessionId: challengeId, authSessionId, userId: found.id, code: '000000', expiresAt: now + OTP_TTL_MS, verifiedAt: now, createdAt: now });
		cookies.delete(CHALLENGE_COOKIE, { path: '/login' });
		redirect(303, '/admin');
	},

	credentials: async ({ request, cookies, getClientAddress, url }) => {
		const form = await request.formData();
		const email = cleanEmail(form.get('email'));
		const password = formString(form.get('password'));
		const next = safeNext(form.get('next'));

		if (!email || !password) {
			return fail(400, {
				step: 'credentials' as const,
				email,
				error: 'أدخل البريد الإلكتروني وكلمة المرور.'
			});
		}

		const db = getDb(getEnv().DB);
		const client = clientKey(getClientAddress);
		const pwKey = guardKey(email, client, 'password');
		// Reserve the attempt atomically BEFORE checking the password: a parallel
		// guessing storm can only ever get MAX_ATTEMPTS verifications per window.
		// The reservation is the failure record; success resets the guard below.
		const claim = await claimLoginAttempt(db, pwKey, MAX_ATTEMPTS, LOCK_MS);
		if (!claim.allowed) {
			return fail(429, {
				step: 'credentials' as const,
				email,
				error: lockMessage(claim.lockedUntil ?? Date.now() + LOCK_MS)
			});
		}

		const check = await credentialsValid(db, email, password);
		if (!check.ok) {
			const result = claim;
			await recordAudit(db, {
				category: 'login',
				title: 'محاولة دخول فاشلة',
				pill: 'failed',
				actor: actorFrom(email, request),
				note: `بريد: ${email}`,
				meta: { email }
			});
			return fail(401, {
				step: 'credentials' as const,
				email,
				error: result.lockedUntil
					? lockMessage(result.lockedUntil)
					: `البريد أو كلمة المرور غير صحيحة. بقيت ${result.attemptsLeft} محاولة قبل إقفال الحساب.`
			});
		}

		// a correct password clears the password counter immediately
		await resetGuard(db, pwKey);
		const userId = check.userId!;

		const [profileRow] = await db
			.select()
			.from(profiles)
			.where(eq(profiles.userId, userId))
			.limit(1);
		if (!profileRow?.isActive) {
			return fail(403, {
				step: 'credentials' as const,
				email,
				error: 'هذا الحساب غير مفعل. راجع مسؤول التشغيل.'
			});
		}

		// The session is created here, once, from the password. The code step then completes it:
		// until the challenge is verified, hooks treats this session as signed out, so the
		// password never has to be kept by the browser for a second call.
		let authSessionId: string;
		try {
			authSessionId = await signInWithBetterAuth(request, email, password);
		} catch (error) {
			console.error('login: session creation failed', error);
			return fail(401, {
				step: 'credentials' as const,
				email,
				error: 'تعذر إنشاء الجلسة. تحقق من البيانات وأعد المحاولة.'
			});
		}
		const now = Date.now();
		const challengeId = randomId('ch', 16);
		const code = generateOtp();
		await db.insert(loginChallenges).values({
			sessionId: challengeId,
			authSessionId,
			userId,
			code,
			expiresAt: now + OTP_TTL_MS,
			verifiedAt: null,
			createdAt: now
		});
		cookies.set(CHALLENGE_COOKIE, challengeId, {
			path: '/login',
			httpOnly: true,
			sameSite: 'lax',
			// explicit, not SvelteKit's default: Secure on https deployments,
			// still settable on plain-http local dev
			secure: url.protocol === 'https:',
			maxAge: 600
		});

		return {
			step: 'otp' as const,
			email,
			devCode: devOtpVisible() ? code : undefined,
			expiresAt: now + OTP_TTL_MS,
			next
		};
	},

	verify: async ({ request, cookies, getClientAddress }) => {
		const form = await request.formData();
		const formEmail = cleanEmail(form.get('email'));
		const next = safeNext(form.get('next'));
		const code = formString(form.get('code')).replace(/\D/g, '');
		const db = getDb(getEnv().DB);
		const challenge = await resolveChallenge(db, cookies, request);
		if (!challenge || challenge.verifiedAt || !challenge.authSessionId) {
			return fail(400, {
				step: 'credentials' as const,
				email: formEmail,
				error: 'رمز التحقق غير صالح. أعد المحاولة.'
			});
		}
		// The bound session must be the caller's session; a stolen challenge cookie
		// alone cannot verify someone else's session.
		const authSessionId = await currentAuthSessionId(request);
		if (!authSessionId || authSessionId !== challenge.authSessionId) {
			return fail(400, {
				step: 'credentials' as const,
				email: formEmail,
				error: 'انتهت جلسة الدخول. أعد إدخال بياناتك.'
			});
		}
		const [owner] = await db.select().from(user).where(eq(user.id, challenge.userId)).limit(1);
		const email = owner?.email ?? formEmail;
		const client = clientKey(getClientAddress);
		const otpKey = guardKey(`user:${challenge.userId}`, client, 'otp');
		if (Date.now() > challenge.expiresAt) {
			return fail(400, {
				step: 'otp' as const,
				email,
				expired: true,
				next,
				error: 'انتهت صلاحية الرمز. اطلب رمزا جديدا.'
			});
		}
		const [profile] = await db
			.select()
			.from(profiles)
			.where(eq(profiles.userId, challenge.userId))
			.limit(1);
		if (!profile?.isActive) {
			return fail(403, {
				step: 'credentials' as const,
				email,
				error: 'هذا الحساب غير مفعل. راجع مسؤول التشغيل.'
			});
		}
		// Reserve the guess atomically before checking the code (same storm guard as
		// the password step); the reservation is the failure record on a wrong code.
		const claim = await claimLoginAttempt(db, otpKey, MAX_OTP_ATTEMPTS, LOCK_MS);
		if (!claim.allowed) {
			return fail(429, {
				step: 'otp' as const,
				email,
				error: lockMessage(claim.lockedUntil ?? Date.now() + LOCK_MS),
				next
			});
		}
		// Atomic claim: exact code + unverified + unexpired + bound session, in SQL.
		// A resend that rotated first, or a parallel verify, makes this lose.
		const claimed =
			code.length === 6 &&
			(await claimOtpVerification(db, {
				challengeId: challenge.sessionId,
				authSessionId,
				code
			}));
		if (!claimed) {
			const [fresh] = await db
				.select()
				.from(loginChallenges)
				.where(eq(loginChallenges.sessionId, challenge.sessionId))
				.limit(1);
			if (fresh?.verifiedAt) {
				return fail(400, {
					step: 'credentials' as const,
					email,
					error: 'رمز التحقق غير صالح. أعد المحاولة.'
				});
			}
			if (fresh && Date.now() > fresh.expiresAt) {
				return fail(400, {
					step: 'otp' as const,
					email,
					expired: true,
					next,
					error: 'انتهت صلاحية الرمز. اطلب رمزا جديدا.'
				});
			}
			const result = claim;
			await recordAudit(db, {
				category: 'login',
				title: 'رمز تحقق خاطئ',
				pill: 'failed',
				actor: actorFrom(email, request),
				note: `بريد: ${email}`,
				meta: { email }
			});
			if (result.lockedUntil) {
				return fail(429, {
					step: 'otp' as const,
					email,
					next,
					error: lockMessage(result.lockedUntil)
				});
			}
			return fail(401, {
				step: 'otp' as const,
				email,
				next,
				error: `رمز التحقق غير صحيح. بقيت ${result.attemptsLeft} محاولة قبل إقفال الحساب.`
			});
		}
		cookies.delete(CHALLENGE_COOKIE, { path: '/login' });
		await resetGuard(db, otpKey);
		await resetGuard(db, guardKey(email, client, 'password'));
		await recordAudit(db, {
			category: 'login',
			title: 'تسجيل دخول',
			pill: 'success',
			actor: actorFrom(email, request, profile),
			note: `دخول ${profile.displayName} (${email})`,
			meta: { email }
		});
		redirect(303, next ?? roleHome(profile.role));
	},

	resend: async ({ request, cookies, getClientAddress }) => {
		const form = await request.formData();
		const formEmail = cleanEmail(form.get('email'));
		const next = safeNext(form.get('next'));
		const db = getDb(getEnv().DB);
		const challenge = await resolveChallenge(db, cookies, request);
		if (!challenge || challenge.verifiedAt || !challenge.authSessionId) {
			return fail(400, {
				step: 'credentials' as const,
				email: formEmail,
				error: 'انتهت جلسة الدخول. أعد إدخال بياناتك.'
			});
		}
		const authSessionId = await currentAuthSessionId(request);
		if (!authSessionId || authSessionId !== challenge.authSessionId) {
			return fail(400, {
				step: 'credentials' as const,
				email: formEmail,
				error: 'انتهت جلسة الدخول. أعد إدخال بياناتك.'
			});
		}
		const [owner] = await db.select().from(user).where(eq(user.id, challenge.userId)).limit(1);
		const email = owner?.email ?? formEmail;
		const client = clientKey(getClientAddress);
		const guard = await guardState(db, guardKey(`user:${challenge.userId}`, client, 'otp'));
		if (guard.lockedUntil) {
			return fail(429, {
				step: 'otp' as const,
				email,
				next,
				error: lockMessage(guard.lockedUntil)
			});
		}
		const now = Date.now();
		const code = generateOtp();
		const expiresAt = now + OTP_TTL_MS;
		// Rotation claims only an unverified challenge bound to this session; if a
		// verify won first, this matches nothing and cannot reopen the challenge.
		const rotated = await rotateOtpChallenge(db, {
			challengeId: challenge.sessionId,
			authSessionId,
			code,
			expiresAt,
			now
		});
		if (!rotated) {
			return fail(400, {
				step: 'credentials' as const,
				email,
				error: 'رمز التحقق غير صالح. أعد المحاولة.'
			});
		}
		cookies.set(CHALLENGE_COOKIE, challenge.sessionId, {
			path: '/login',
			httpOnly: true,
			sameSite: 'lax',
			secure: new URL(request.url).protocol === 'https:',
			maxAge: 600
		});
		return {
			step: 'otp' as const,
			email,
			devCode: devOtpVisible() ? code : undefined,
			expiresAt,
			next
		};
	}
};
