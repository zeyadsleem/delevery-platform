/**
 * Demo seeding is opt-in. The seed creates known accounts with one shared password,
 * so it must never run because a database happened to be empty: on a fresh production
 * database that would publish a working login for anyone who read the repository.
 * Only an explicit `SEED_DEMO_DATA=true` in the environment turns it on.
 */
export function shouldSeedDemoData(raw: string | undefined | null): boolean {
	return (raw ?? '').trim().toLowerCase() === 'true';
}
