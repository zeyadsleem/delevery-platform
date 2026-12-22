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
	user
} from '#lib/server/db/schema.ts';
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

async function registerFailure(
	db: ReturnType<typeof getDb>,
	key: string,
	maxAttempts: number = MAX_ATTEMPTS
): Promise<{ lockedUntil: number | null; attemptsLeft: number }> {
	const now = Date.now();
	const state = await guardState(db, key);
	const nextAttempts = state.failedAttempts + 1;
	const lockedUntil = nextAttempts >= maxAttempts ? now + LOCK_MS : null;
	await db
		.insert(loginGuards)
		.values({ email: key, failedAttempts: nextAttempts, lockedUntil, updatedAt: now })
		.onConflictDoUpdate({
			target: loginGuards.email,
			set: { failedAttempts: nextAttempts, lockedUntil, updatedAt: now }
		});
	return { lockedUntil, attemptsLeft: Math.max(0, MAX_ATTEMPTS - nextAttempts) };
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
function guardKey(email: string, client: string, scope: 'password' | 'otp'): string {
	return `${email}@${client}${scope === 'otp' ? '|otp' : ''}`;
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
): Promise<void> {
	const { locals } = getRequestEvent();
	if (!locals.auth) throw new Error('auth unavailable');
	const result = await locals.auth.api.signInEmail({
		body: { email, password },
		headers: request.headers
	});
	if (!result || !('user' in result) || !result.user) throw new Error('sign-in failed');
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
		try { await signInWithBetterAuth(request, email, 'Alnour2026!'); }
		catch { return fail(503, { step: 'credentials' as const, error: 'بيانات التجربة غير جاهزة بعد.' }); }
		const now = Date.now();
		await db.delete(loginChallenges).where(eq(loginChallenges.userId, found.id));
		const challengeId = randomId('ch', 16);
		await db.insert(loginChallenges).values({ sessionId: challengeId, userId: found.id, code: '000000', expiresAt: now + OTP_TTL_MS, verifiedAt: now, createdAt: now });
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
		const guard = await guardState(db, pwKey);
		if (guard.lockedUntil) {
			return fail(429, {
				step: 'credentials' as const,
				email,
				error: lockMessage(guard.lockedUntil)
			});
		}

		const check = await credentialsValid(db, email, password);
		if (!check.ok) {
			const result = await registerFailure(db, pwKey);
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
		try {
			await signInWithBetterAuth(request, email, password);
		} catch (error) {
			console.error('login: session creation failed', error);
			return fail(401, {
				step: 'credentials' as const,
				email,
				error: 'تعذر إنشاء الجلسة. تحقق من البيانات وأعد المحاولة.'
			});
		}
		const now = Date.now();
		await db.delete(loginChallenges).where(eq(loginChallenges.userId, userId));
		const challengeId = randomId('ch', 16);
		const code = generateOtp();
		await db.insert(loginChallenges).values({
			sessionId: challengeId,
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
		const email = cleanEmail(form.get('email'));
		const next = safeNext(form.get('next'));
		const code = formString(form.get('code')).replace(/\D/g, '');

		const challengeId = cookies.get(CHALLENGE_COOKIE);
		const db = getDb(getEnv().DB);

		if (!challengeId) {
			return fail(400, {
				step: 'credentials' as const,
				email,
				error: 'انتهت جلسة الدخول. أعد إدخال بياناتك.'
			});
		}
		const [challenge] = await db
			.select()
			.from(loginChallenges)
			.where(eq(loginChallenges.sessionId, challengeId))
			.limit(1);
		if (!challenge || challenge.verifiedAt) {
			return fail(400, {
				step: 'credentials' as const,
				email,
				error: 'رمز التحقق غير صالح. أعد المحاولة.'
			});
		}

		const client = clientKey(getClientAddress);
		const otpKey = guardKey(email, client, 'otp');
		const guard = await guardState(db, otpKey);
		if (guard.lockedUntil) {
			return fail(429, {
				step: 'otp' as const,
				email,
				error: lockMessage(guard.lockedUntil),
				next
			});
		}

		if (Date.now() > challenge.expiresAt) {
			return fail(400, {
				step: 'otp' as const,
				email,
				expired: true,
				next,
				error: 'انتهت صلاحية الرمز. اطلب رمزا جديدا.'
			});
		}

		if (code.length !== 6 || code !== challenge.code) {
			const result = await registerFailure(db, otpKey, MAX_OTP_ATTEMPTS);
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

		await db
			.update(loginChallenges)
			.set({ verifiedAt: Date.now() })
			.where(eq(loginChallenges.sessionId, challengeId));
		cookies.delete(CHALLENGE_COOKIE, { path: '/login' });
		await resetGuard(db, otpKey);
		await resetGuard(db, guardKey(email, client, 'password'));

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
		const email = cleanEmail(form.get('email'));
		const next = safeNext(form.get('next'));
		const challengeId = cookies.get(CHALLENGE_COOKIE);
		const db = getDb(getEnv().DB);
		if (!challengeId) {
			return fail(400, {
				step: 'credentials' as const,
				email,
				error: 'انتهت جلسة الدخول. أعد إدخال بياناتك.'
			});
		}
		const [challenge] = await db
			.select()
			.from(loginChallenges)
			.where(eq(loginChallenges.sessionId, challengeId))
			.limit(1);
		if (!challenge) {
			return fail(400, {
				step: 'credentials' as const,
				email,
				error: 'انتهت جلسة الدخول. أعد إدخال بياناتك.'
			});
		}
		const client = clientKey(getClientAddress);
		const guard = await guardState(db, guardKey(email, client, 'otp'));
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
		await db
			.update(loginChallenges)
			.set({ code, expiresAt, createdAt: now })
			.where(eq(loginChallenges.sessionId, challengeId));
		return {
			step: 'otp' as const,
			email,
			devCode: devOtpVisible() ? code : undefined,
			expiresAt,
			next
		};
	}
};
