/**
 * The area's own list of streets and landmarks, and the check of a typed address against it.
 *
 * The area decides the fee, so an address the area does not know is a question worth asking
 * before the shipment is priced and registered — and an address that belongs to a different
 * area outright (its street, or its district name) is a stronger one. The check never
 * refuses on its own: createShipment refuses a miss unless the street was added to the area
 * or a reason was written, and the reason is stored on the shipment and shown on it.
 *
 * An area with no street list at all cannot be checked, and the verdict says so
 * ('unlisted') instead of blocking every address: a new area must not trap its first
 * shipments, and the screen shows that the binding is missing rather than pretending.
 */
import { asc, eq } from 'drizzle-orm';
import type { Db } from '../db/index';
import { areaStreets, areas } from '../db/schema';
import {
	matchAddressToArea,
	mentionsPlace,
	normalizeArabic,
	type AddressMatch
} from '../domain/address-match';
import { randomId } from '../domain/ids';
import { recordAudit } from './audit';
import { ServiceError, type Actor } from './types';

export type AreaStreet = { id: string; areaId: string; kind: 'street' | 'landmark'; name: string };

export type AddressVerdictKind = 'match' | 'other_area' | 'unknown' | 'unlisted';

export type AddressCheck = {
	areaId: string;
	areaName: string;
	kind: AddressVerdictKind;
	match: AddressMatch;
	/** when the address belongs elsewhere: which area, and what in the address says so */
	otherArea: { id: string; name: string; hit: string } | null;
	/** the chosen area's list, so the operator can see what it does know */
	streets: AreaStreet[];
};

export async function listAreaStreets(db: Db, areaId: string): Promise<AreaStreet[]> {
	const rows = await db
		.select({
			id: areaStreets.id,
			areaId: areaStreets.areaId,
			kind: areaStreets.kind,
			name: areaStreets.name
		})
		.from(areaStreets)
		.where(eq(areaStreets.areaId, areaId))
		.orderBy(asc(areaStreets.kind), asc(areaStreets.name));
	return rows;
}

/** Every area's list, grouped — the create screen's dependent address suggestions. */
export async function listAllAreaStreets(db: Db): Promise<Record<string, AreaStreet[]>> {
	const rows = await db
		.select({
			id: areaStreets.id,
			areaId: areaStreets.areaId,
			kind: areaStreets.kind,
			name: areaStreets.name
		})
		.from(areaStreets)
		.orderBy(asc(areaStreets.kind), asc(areaStreets.name));
	const grouped: Record<string, AreaStreet[]> = {};
	for (const row of rows as AreaStreet[]) (grouped[row.areaId] ??= []).push(row);
	return grouped;
}

export async function checkAddress(
	db: Db,
	areaId: string,
	address: string
): Promise<AddressCheck | null> {
	const [area] = await db.select().from(areas).where(eq(areas.id, areaId)).limit(1);
	if (!area) return null;
	const [allAreas, grouped] = await Promise.all([
		db.select({ id: areas.id, name: areas.name }).from(areas),
		listAllAreaStreets(db)
	]);
	const streets = grouped[area.id] ?? [];
	const match = matchAddressToArea(address, streets);

	// Does the address belong somewhere else? A district named outright, or another area's
	// street matched in full while the chosen area matches weakly or not at all. A full
	// match at home wins over a full match away (شارع البحر exists in two cities; the
	// operator's chosen area is the tie-break, not an accusation).
	let otherArea: AddressCheck['otherArea'] = null;
	if (!mentionsPlace(address, area.name)) {
		for (const other of allAreas) {
			if (other.id === area.id) continue;
			if (mentionsPlace(address, other.name)) {
				otherArea = { id: other.id, name: other.name, hit: other.name };
				break;
			}
		}
	}
	if (!otherArea && match.strength !== 'full') {
		for (const other of allAreas) {
			if (other.id === area.id) continue;
			const otherMatch = matchAddressToArea(address, grouped[other.id] ?? []);
			if (otherMatch.strength === 'full' && otherMatch.hit) {
				otherArea = { id: other.id, name: other.name, hit: otherMatch.hit };
				break;
			}
		}
	}

	const kind: AddressVerdictKind =
		streets.length === 0 && !otherArea
			? 'unlisted'
			: otherArea
				? 'other_area'
				: match.matched
					? 'match'
					: 'unknown';
	return { areaId: area.id, areaName: area.name, kind, match, otherArea, streets };
}

/**
 * Add a street or landmark to an area, once. The same name typed twice — with a different
 * hamza, a taa marbuta or a stray tatweel — is the same street, so the second add returns
 * the first row instead of growing a list that says the same thing twice.
 */
export async function addAreaStreet(
	db: Db,
	input: { areaId: string; name: string; kind?: 'street' | 'landmark' },
	actor: Actor
): Promise<{ street: AreaStreet; created: boolean }> {
	const name = (input.name ?? '').trim().replace(/\s+/g, ' ');
	if (name.length < 3 || name.length > 80) {
		throw new ServiceError('اسم الشارع غير صالح', 'validation_error', 422);
	}
	const [area] = await db.select().from(areas).where(eq(areas.id, input.areaId)).limit(1);
	if (!area) throw new ServiceError('المنطقة غير موجودة', 'area_not_found', 404);
	const existing = await listAreaStreets(db, area.id);
	const wanted = normalizeArabic(name);
	const same = existing.find((s) => normalizeArabic(s.name) === wanted);
	if (same) return { street: same, created: false };

	const row: AreaStreet = {
		id: randomId('as', 10),
		areaId: area.id,
		kind: input.kind ?? 'street',
		name
	};
	await db.insert(areaStreets).values({ ...row, createdAt: Date.now() });
	await recordAudit(db, {
		category: 'shipment',
		title: `إضافة ${row.kind === 'landmark' ? 'معلم' : 'شارع'} إلى ${area.name}`,
		pill: 'change',
		actor,
		note: `${name} — أضيف إلى قائمة ${area.name} ليُطابق العنوان عنده`,
		after: { areaId: area.id, name, kind: row.kind }
	});
	return { street: row, created: true };
}
