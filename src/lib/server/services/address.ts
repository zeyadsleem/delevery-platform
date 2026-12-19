/**
 * The area's own list of streets and landmarks, and the check of a typed address against it.
 *
 * The area decides the fee, so an address that the area does not know is a question worth asking
 * before the shipment is priced and registered. The check never refuses on its own: the console
 * offers to add the missing street to the area, or to accept the address with a written reason,
 * and the reason is stored on the shipment and shown on it.
 */
import { asc, eq } from 'drizzle-orm';
import type { Db } from '../db/index';
import { areaStreets, areas } from '../db/schema';
import { matchAddressToArea, normalizeArabic, type AddressMatch } from '../domain/address-match';
import { randomId } from '../domain/ids';
import { recordAudit } from './audit';
import { ServiceError, type Actor } from './types';

export type AreaStreet = { id: string; areaId: string; kind: 'street' | 'landmark'; name: string };

export type AddressCheck = {
	areaId: string;
	areaName: string;
	match: AddressMatch;
	/** the area's list, so the operator can see what it does know */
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
	return rows as AreaStreet[];
}

export async function checkAddress(
	db: Db,
	areaId: string,
	address: string
): Promise<AddressCheck | null> {
	const [area] = await db.select().from(areas).where(eq(areas.id, areaId)).limit(1);
	if (!area) return null;
	const streets = await listAreaStreets(db, area.id);
	return {
		areaId: area.id,
		areaName: area.name,
		match: matchAddressToArea(address, streets),
		streets
	};
}

/**
 * Add a street or landmark to an area, once. The same name typed twice — with a different hamza,
 * a taa marbuta or a stray tatweel — is the same street, so the second add returns the first row
 * instead of growing a list that says the same thing twice.
 */
export async function addAreaStreet(
	db: Db,
	input: { areaId: string; name: string; kind?: 'street' | 'landmark' },
	actor: Actor
): Promise<{ street: AreaStreet; created: boolean }> {
	const name = (input.name ?? '').trim().replace(/\s+/g, ' ');
	if (name.length < 3) {
		throw new ServiceError('اسم الشارع قصير جدًا', 'validation_error', 422);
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
