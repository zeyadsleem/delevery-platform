import type { Db } from '../db/index';

/**
 * Atomic login/OTP guards. Every counter and claim below is one SQL statement whose
 * WHERE/SET carries the guard, so parallel attempts cannot read the same state and
 * write the same absolute value back. Auth fails closed: a Better Auth session is
 * usable only when a verified challenge bound to that exact session id exists —
 * the challenge cookie is UI state, never the proof.
 */

function rawClient(db: Db): D1Database {
	const client = (db as unknown as { $client?: D1Database }).$client;
	if (!client) throw new Error('login guard needs the raw D1 client');
	return client;
}

export async function registerLoginFailure(
	db: Db,
	key: string,
	maxAttempts: number,
	lockMs: number,
	now = Date.now()
): Promise<{ lockedUntil: number | null; attemptsLeft: number; failedAttempts: number }> {
	const lockUntil = now + lockMs;
	const row = await rawClient(db)
		.prepare(
			`INSERT INTO login_guards (email, failed_attempts, locked_until, updated_at)
			 VALUES (?, 1, CASE WHEN 1 >= ? THEN ? ELSE NULL END, ?)
			 ON CONFLICT(email) DO UPDATE SET
			   failed_attempts = CASE
			     WHEN locked_until IS NOT NULL AND locked_until <= ? THEN 1
			     ELSE failed_attempts + 1 END,
			   locked_until = CASE
			     WHEN locked_until IS NOT NULL AND locked_until > ? THEN locked_until
			     WHEN (CASE WHEN locked_until IS NOT NULL AND locked_until <= ?
			           THEN 1 ELSE failed_attempts + 1 END) >= ? THEN ?
			     ELSE NULL END,
			   updated_at = ?
			 RETURNING failed_attempts, locked_until`
		)
		.bind(key, maxAttempts, lockUntil, now, now, now, now, maxAttempts, lockUntil, now)
		.first<{ failed_attempts: number; locked_until: number | null }>();
	const failedAttempts = Number(row?.failed_attempts ?? maxAttempts);
	return {
		lockedUntil: row?.locked_until ?? null,
		attemptsLeft: Math.max(0, maxAttempts - failedAttempts),
		failedAttempts
	};
}

/**
 * Claim OTP verification in one conditional UPDATE: exact challenge, exact bound
 * auth session, exact code, still unverified, still unexpired. A resend that
 * rotated the code first makes the old code lose here; a second verify loses too.
 */
export async function claimOtpVerification(
	db: Db,
	input: { challengeId: string; authSessionId: string; code: string; now?: number }
): Promise<boolean> {
	const now = input.now ?? Date.now();
	const row = await rawClient(db)
		.prepare(
			`UPDATE login_challenges SET verified_at = ?
			 WHERE session_id = ? AND auth_session_id = ? AND code = ?
			   AND verified_at IS NULL AND expires_at > ?
			 RETURNING session_id`
		)
		.bind(now, input.challengeId, input.authSessionId, input.code, now)
		.first<{ session_id: string }>();
	return Boolean(row);
}

/**
 * Rotate the code only while the challenge is unverified and bound to this exact
 * auth session. If verification claimed first, rotation matches nothing and the
 * verified challenge cannot be reopened by a racing resend.
 */
export async function rotateOtpChallenge(
	db: Db,
	input: {
		challengeId: string;
		authSessionId: string;
		code: string;
		expiresAt: number;
		now?: number;
	}
): Promise<boolean> {
	const now = input.now ?? Date.now();
	const row = await rawClient(db)
		.prepare(
			`UPDATE login_challenges SET code = ?, expires_at = ?, created_at = ?
			 WHERE session_id = ? AND auth_session_id = ? AND verified_at IS NULL
			 RETURNING session_id`
		)
		.bind(input.code, input.expiresAt, now, input.challengeId, input.authSessionId)
		.first<{ session_id: string }>();
	return Boolean(row);
}

/** True only when this exact auth session completed its OTP challenge. */
export async function sessionOtpVerified(db: Db, authSessionId: string): Promise<boolean> {
	const row = await rawClient(db)
		.prepare(
			`SELECT verified_at FROM login_challenges
			 WHERE auth_session_id = ? AND verified_at IS NOT NULL LIMIT 1`
		)
		.bind(authSessionId)
		.first<{ verified_at: number }>();
	return Boolean(row);
}
