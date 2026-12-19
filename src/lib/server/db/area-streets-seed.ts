import { sql } from 'drizzle-orm';
import type { Db } from './index';
import { areaStreets, areas } from './schema';

/**
 * The streets and landmarks each seeded area actually contains. Real names for the districts
 * the demo covers, so an address an operator would type matches, and a miss means something.
 * This list is the binding between the free-text address and the pricing area: without it
 * there is nothing honest to check the address against (see PLAN.md, the address gap).
 */
export const AREA_STREET_SEEDS: { areaId: string; kind: 'street' | 'landmark'; name: string }[] = [
	{ areaId: 'ar_krd', kind: 'street', name: 'عباس العقاد' },
	{ areaId: 'ar_krd', kind: 'street', name: 'مصطفى النحاس' },
	{ areaId: 'ar_krd', kind: 'street', name: 'مكرم عبيد' },
	{ areaId: 'ar_krd', kind: 'street', name: 'شارع الطيران' },
	{ areaId: 'ar_krd', kind: 'landmark', name: 'ميدان الساعة' },
	{ areaId: 'ar_krd', kind: 'landmark', name: 'الحي العاشر' },
	{ areaId: 'ar_jad', kind: 'street', name: 'شارع الحجاز' },
	{ areaId: 'ar_jad', kind: 'street', name: 'شارع الميرغني' },
	{ areaId: 'ar_jad', kind: 'street', name: 'شارع العروبة' },
	{ areaId: 'ar_jad', kind: 'landmark', name: 'ميدان هليوبوليس' },
	{ areaId: 'ar_jad', kind: 'landmark', name: 'ميدان المحكمة' },
	{ areaId: 'ar_jad', kind: 'street', name: 'شارع إبراهيم اللقاني' },
	{ areaId: 'ar_adm', kind: 'street', name: 'شارع طلعت حرب' },
	{ areaId: 'ar_adm', kind: 'street', name: 'شارع قصر النيل' },
	{ areaId: 'ar_adm', kind: 'street', name: 'شارع عبد الخالق ثروت' },
	{ areaId: 'ar_adm', kind: 'street', name: 'شارع شريف' },
	{ areaId: 'ar_adm', kind: 'landmark', name: 'ميدان التحرير' },
	{ areaId: 'ar_adm', kind: 'landmark', name: 'ميدان العتبة' },
	{ areaId: 'ar_slk', kind: 'street', name: 'شارع شبرا' },
	{ areaId: 'ar_slk', kind: 'street', name: 'الترعة البولاقية' },
	{ areaId: 'ar_slk', kind: 'landmark', name: 'ميدان الخلفاوي' },
	{ areaId: 'ar_slk', kind: 'street', name: 'شارع أحمد حلمي' },
	{ areaId: 'ar_mns', kind: 'street', name: 'شارع التحرير' },
	{ areaId: 'ar_mns', kind: 'street', name: 'شارع مصدق' },
	{ areaId: 'ar_mns', kind: 'street', name: 'شارع محيي الدين أبو العز' },
	{ areaId: 'ar_mns', kind: 'landmark', name: 'ميدان المساحة' },
	{ areaId: 'ar_mns', kind: 'landmark', name: 'ميدان الدقي' },
	{ areaId: 'ar_yrm', kind: 'street', name: 'شارع جامعة الدول العربية' },
	{ areaId: 'ar_yrm', kind: 'street', name: 'شارع لبنان' },
	{ areaId: 'ar_yrm', kind: 'street', name: 'شارع شهاب' },
	{ areaId: 'ar_yrm', kind: 'landmark', name: 'ميدان سفنكس' },
	{ areaId: 'ar_yrm', kind: 'street', name: 'شارع وادي النيل' },
	{ areaId: 'ar_bsr', kind: 'street', name: 'شارع الهرم' },
	{ areaId: 'ar_bsr', kind: 'street', name: 'شارع فيصل' },
	{ areaId: 'ar_bsr', kind: 'street', name: 'المريوطية' },
	{ areaId: 'ar_bsr', kind: 'landmark', name: 'ميدان الرماية' },
	{ areaId: 'ar_bsr', kind: 'landmark', name: 'هضبة الأهرام' },
	{ areaId: 'ar_dor', kind: 'street', name: 'شارع فوزي معاذ' },
	{ areaId: 'ar_dor', kind: 'street', name: 'شارع مصطفى كامل' },
	{ areaId: 'ar_dor', kind: 'landmark', name: 'ميدان فيكتور عمانويل' },
	{ areaId: 'ar_dor', kind: 'street', name: 'شارع النصر' },
	{ areaId: 'ar_rsh', kind: 'street', name: 'شارع سوريا' },
	{ areaId: 'ar_rsh', kind: 'street', name: 'شارع بورسعيد' },
	{ areaId: 'ar_rsh', kind: 'landmark', name: 'محطة سيدي جابر' },
	{ areaId: 'ar_rsh', kind: 'street', name: 'شارع الجيش' },
	{ areaId: 'ar_njf', kind: 'street', name: 'البيطاش' },
	{ areaId: 'ar_njf', kind: 'street', name: 'الهانوفيل' },
	{ areaId: 'ar_njf', kind: 'landmark', name: 'شاطئ العجمي' },
	{ areaId: 'ar_njf', kind: 'landmark', name: 'العجمي البلد' },
	{ areaId: 'ar_njf', kind: 'street', name: 'شارع 45' },
	{ areaId: 'ar_kdh', kind: 'street', name: 'شارع البحر' },
	{ areaId: 'ar_kdh', kind: 'landmark', name: 'ميدان المحطة' },
	{ areaId: 'ar_kdh', kind: 'street', name: 'شارع سعد زغلول' },
	{ areaId: 'ar_kdh', kind: 'street', name: 'شارع الجيش' },
	{ areaId: 'ar_kdh', kind: 'landmark', name: 'أبو علي' },
	{ areaId: 'ar_shl', kind: 'street', name: 'شارع البحر' },
	{ areaId: 'ar_shl', kind: 'street', name: 'شارع الجيش' },
	{ areaId: 'ar_shl', kind: 'landmark', name: 'ميدان الساعة' },
	{ areaId: 'ar_shl', kind: 'street', name: 'شارع سعيد' },
	{ areaId: 'ar_shl', kind: 'street', name: 'شارع عبد الله النديم' }
];

/**
 * Fill the street lists when they are empty and their areas exist. Runs on every boot of a
 * demo-seeded database: a database created before this table existed has shipments, so the
 * demo seed never runs again, and without this backfill every area would look "unlisted"
 * and the address check would silently never bind. Idempotent — a non-empty list (seeded
 * or grown by operators adding streets) is left exactly as it is.
 *
 * Chunked at 16 rows: 16 × 5 columns = 80 bound parameters, under D1's 100 limit.
 */
export async function ensureAreaStreets(db: Db): Promise<void> {
	const [count] = await db.select({ n: sql<number>`count(*)` }).from(areaStreets);
	if (Number(count?.n ?? 0) > 0) return;
	const areaRows = await db.select({ id: areas.id }).from(areas);
	const existing = new Set(areaRows.map((a) => a.id));
	const rows = AREA_STREET_SEEDS.filter((s) => existing.has(s.areaId)).map((s, i) => ({
		id: `as_${String(i + 1).padStart(3, '0')}`,
		areaId: s.areaId,
		kind: s.kind,
		name: s.name,
		createdAt: Date.now()
	}));
	for (let i = 0; i < rows.length; i += 16) {
		await db.insert(areaStreets).values(rows.slice(i, i + 16));
	}
}
