import { sql } from 'drizzle-orm';
import { hashPassword } from 'better-auth/crypto';
import type { Db } from './index';
import * as t from './schema';
import {
	DAY_MS,
	HOUR_MS,
	MINUTE_MS,
	formatDateTime,
	startOfBaghdadDay
} from '#lib/domain/clock.ts';
import { calculateQuote } from '../domain/pricing';
import { buildReturnLines, postJournal, CHART_OF_ACCOUNTS } from '../domain/ledger';
import { buildDeliveryLines, buildHandoverLines, buildSettlementLines } from '../domain/ledger';
import { NOTIFICATION_TEMPLATES, TEMPLATE_BY_KEY, renderTemplate } from '../domain/templates';
import { sha256Hex } from '../domain/ids';
import { statusLabel, type ShipmentStatus } from '#lib/domain/state-machine.ts';

/* Deterministic generator so every fresh local database has the same dataset. */
function mulberry32(seed: number): () => number {
	let a = seed;
	return () => {
		a |= 0;
		a = (a + 0x6d2b79f5) | 0;
		let value = Math.imul(a ^ (a >>> 15), 1 | a);
		value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
		return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
	};
}

const rand = mulberry32(20261217);
const int = (min: number, max: number): number => min + Math.floor(rand() * (max - min + 1));
const pick = <T>(items: readonly T[]): T => items[Math.floor(rand() * items.length)];
const pad = (n: number, len: number): string => String(n).padStart(len, '0');

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const tokenFrom = (): string => {
	const part = (): string =>
		Array.from({ length: 5 }, () => ALPHABET[Math.floor(rand() * ALPHABET.length)]).join('');
	return `${part()}-${part()}`;
};

async function insertRows<T extends Parameters<Db['insert']>[0]>(
	db: Db,
	table: T,
	rows: T['$inferInsert'][]
): Promise<void> {
	for (const row of rows) {
		await db.insert(table).values(row);
	}
}

export async function seedDatabase(
	db: Db,
	d1: D1Database,
	options: { origin?: string } = {}
): Promise<void> {
	const origin = (options.origin || 'http://localhost:5173').replace(/\/$/, '');
	const now = Date.now();
	const todayStart = startOfBaghdadDay(now);
	const DEMO_PASSWORD = 'Alnour2026!';
	const passwordHash = await hashPassword(DEMO_PASSWORD);

	/* ---------------------------------------------------------------- */
	/* Branches                                                         */
	/* ---------------------------------------------------------------- */
	const branchRows: (typeof t.branches.$inferInsert)[] = [
		{
			id: 'br_krd',
			code: 'CAI-NSR',
			name: 'فرع مدينة نصر',
			city: 'القاهرة',
			managerName: 'مريم عبد الرزاق',
			phone: '0100 123 4567',
			address: 'شارع عباس العقاد، مدينة نصر، القاهرة',
			lat: 30.0545,
			lng: 31.3374,
			createdAt: now - 300 * DAY_MS
		},
		{
			id: 'br_mns',
			code: 'GIZ-DQY',
			name: 'فرع الدقي',
			city: 'الجيزة',
			managerName: 'عمر خالد',
			phone: '0100 123 4568',
			address: 'شارع التحرير، الدقي، الجيزة',
			lat: 30.0384,
			lng: 31.2006,
			createdAt: now - 300 * DAY_MS
		},
		{
			id: 'br_adm',
			code: 'CAI-DTN',
			name: 'فرع وسط البلد',
			city: 'القاهرة',
			managerName: 'سيف الدين هادي',
			phone: '0100 123 4569',
			address: 'شارع طلعت حرب، وسط البلد، القاهرة',
			lat: 30.0459,
			lng: 31.241,
			createdAt: now - 300 * DAY_MS
		},
		{
			id: 'br_dor',
			code: 'ALX-SMH',
			name: 'فرع سموحة',
			city: 'الإسكندرية',
			managerName: 'أحمد فاضل',
			phone: '0100 123 4570',
			address: 'شارع فوزي معاذ، سموحة، الإسكندرية',
			lat: 31.2156,
			lng: 29.9448,
			createdAt: now - 300 * DAY_MS
		},
		{
			id: 'br_kdh',
			code: 'GHR-MHL',
			name: 'فرع المحلة الكبرى',
			city: 'الغربية',
			managerName: 'حسام الدين جبار',
			phone: '0100 123 4571',
			address: 'شارع البحر، المحلة الكبرى، الغربية',
			lat: 30.9706,
			lng: 31.1663,
			createdAt: now - 300 * DAY_MS
		},
		{
			id: 'br_bsr',
			code: 'GIZ-HRM',
			name: 'فرع الهرم',
			city: 'الجيزة',
			managerName: 'علي جاسم',
			phone: '0100 123 4572',
			address: 'شارع الهرم، الجيزة',
			lat: 29.995,
			lng: 31.145,
			createdAt: now - 300 * DAY_MS
		},
		{
			id: 'br_njf',
			code: 'ALX-AJM',
			name: 'فرع العجمي',
			city: 'الإسكندرية',
			managerName: 'حيدر عباس',
			phone: '0100 123 4573',
			address: 'شارع البيطاش، العجمي، الإسكندرية',
			lat: 31.133,
			lng: 29.829,
			createdAt: now - 300 * DAY_MS
		}
	];
	await insertRows(db, t.branches, branchRows);

	/* ---------------------------------------------------------------- */
	/* Areas + rate cards                                               */
	/* ---------------------------------------------------------------- */
	type AreaSeed = {
		id: string;
		name: string;
		city: string;
		branchId: string;
		lat: number;
		lng: number;
		baseFee: number;
		codFeeBps: number;
		returnFee: number;
		extraKgFee: number;
	};
	const areaSeeds: AreaSeed[] = [
		{
			id: 'ar_krd',
			name: 'مدينة نصر',
			city: 'القاهرة',
			branchId: 'br_krd',
			lat: 30.058,
			lng: 31.33,
			baseFee: 45,
			codFeeBps: 100,
			returnFee: 25,
			extraKgFee: 5
		},
		{
			id: 'ar_jad',
			name: 'مصر الجديدة',
			city: 'القاهرة',
			branchId: 'br_krd',
			lat: 30.09,
			lng: 31.32,
			baseFee: 50,
			codFeeBps: 100,
			returnFee: 25,
			extraKgFee: 5
		},
		{
			id: 'ar_mns',
			name: 'الدقي',
			city: 'الجيزة',
			branchId: 'br_mns',
			lat: 30.038,
			lng: 31.201,
			baseFee: 45,
			codFeeBps: 100,
			returnFee: 25,
			extraKgFee: 5
		},
		{
			id: 'ar_yrm',
			name: 'المهندسين',
			city: 'الجيزة',
			branchId: 'br_mns',
			lat: 30.056,
			lng: 31.2,
			baseFee: 55,
			codFeeBps: 100,
			returnFee: 30,
			extraKgFee: 6
		},
		{
			id: 'ar_adm',
			name: 'وسط البلد',
			city: 'القاهرة',
			branchId: 'br_adm',
			lat: 30.045,
			lng: 31.24,
			baseFee: 45,
			codFeeBps: 100,
			returnFee: 25,
			extraKgFee: 5
		},
		{
			id: 'ar_slk',
			name: 'شبرا',
			city: 'القاهرة',
			branchId: 'br_adm',
			lat: 30.09,
			lng: 31.245,
			baseFee: 50,
			codFeeBps: 100,
			returnFee: 25,
			extraKgFee: 5
		},
		{
			id: 'ar_dor',
			name: 'سموحة',
			city: 'الإسكندرية',
			branchId: 'br_dor',
			lat: 31.216,
			lng: 29.945,
			baseFee: 50,
			codFeeBps: 100,
			returnFee: 30,
			extraKgFee: 6
		},
		{
			id: 'ar_rsh',
			name: 'سيدي جابر',
			city: 'الإسكندرية',
			branchId: 'br_dor',
			lat: 31.219,
			lng: 29.942,
			baseFee: 50,
			codFeeBps: 100,
			returnFee: 30,
			extraKgFee: 6
		},
		{
			id: 'ar_kdh',
			name: 'المحلة الكبرى',
			city: 'الغربية',
			branchId: 'br_kdh',
			lat: 30.97,
			lng: 31.166,
			baseFee: 55,
			codFeeBps: 100,
			returnFee: 30,
			extraKgFee: 6
		},
		{
			id: 'ar_shl',
			name: 'طنطا',
			city: 'الغربية',
			branchId: 'br_kdh',
			lat: 30.788,
			lng: 31.0,
			baseFee: 60,
			codFeeBps: 100,
			returnFee: 35,
			extraKgFee: 7
		},
		{
			id: 'ar_bsr',
			name: 'الهرم',
			city: 'الجيزة',
			branchId: 'br_bsr',
			lat: 29.995,
			lng: 31.145,
			baseFee: 55,
			codFeeBps: 150,
			returnFee: 30,
			extraKgFee: 6
		},
		{
			id: 'ar_njf',
			name: 'العجمي',
			city: 'الإسكندرية',
			branchId: 'br_njf',
			lat: 31.133,
			lng: 29.829,
			baseFee: 60,
			codFeeBps: 150,
			returnFee: 35,
			extraKgFee: 7
		}
	];
	await insertRows(
		db,
		t.areas,
		areaSeeds.map((a) => ({
			id: a.id,
			name: a.name,
			city: a.city,
			branchId: a.branchId,
			lat: a.lat,
			lng: a.lng
		}))
	);
	await insertRows(
		db,
		t.rateCards,
		areaSeeds.map((a) => ({
			id: `rc_${a.id}`,
			areaId: a.id,
			baseFee: a.baseFee,
			codFeeBps: a.codFeeBps,
			returnFee: a.returnFee,
			weightIncludedG: 1000,
			extraKgFee: a.extraKgFee,
			updatedAt: now - 30 * DAY_MS
		}))
	);
	// The streets and landmarks each area actually contains. Real names for the districts the demo
	// covers, so an address an operator would type matches, and a miss means something.
	const streetSeeds: { areaId: string; kind: 'street' | 'landmark'; name: string }[] = [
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
	await insertRows(
		db,
		t.areaStreets,
		streetSeeds.map((s2, i) => ({
			id: `as_${String(i + 1).padStart(3, '0')}`,
			areaId: s2.areaId,
			kind: s2.kind,
			name: s2.name,
			createdAt: now - 300 * DAY_MS
		}))
	);

	const areaById = new Map(areaSeeds.map((a) => [a.id, a]));

	/* ---------------------------------------------------------------- */
	/* Couriers + merchants                                             */
	/* ---------------------------------------------------------------- */
	const courierRows: (typeof t.couriers.$inferInsert)[] = [
		{
			id: 'cr_ahmed',
			code: 'CR-01',
			name: 'أحمد المصري',
			phone: '0111 111 2201',
			branchId: 'br_krd',
			vehicle: 'دراجة نارية',
			capacity: 12,
			status: 'available',
			lat: 30.0572,
			lng: 31.3321,
			zone: 'مدينة نصر',
			lastPingAt: now - 2 * MINUTE_MS,
			createdAt: now - 200 * DAY_MS
		},
		{
			id: 'cr_hasan',
			code: 'CR-02',
			name: 'حسن عبد الله',
			phone: '0111 111 2202',
			branchId: 'br_krd',
			vehicle: 'دراجة نارية',
			capacity: 12,
			status: 'busy',
			lat: 30.089,
			lng: 31.318,
			zone: 'مصر الجديدة',
			lastPingAt: now - 4 * MINUTE_MS,
			createdAt: now - 190 * DAY_MS
		},
		{
			id: 'cr_laith',
			code: 'CR-03',
			name: 'كريم مصطفى',
			phone: '0111 111 2203',
			branchId: 'br_mns',
			vehicle: 'دراجة نارية',
			capacity: 10,
			status: 'available',
			lat: 30.0377,
			lng: 31.2025,
			zone: 'الدقي',
			lastPingAt: now - 6 * MINUTE_MS,
			createdAt: now - 180 * DAY_MS
		},
		{
			id: 'cr_saif',
			code: 'CR-04',
			name: 'سيف الدين',
			phone: '0111 111 2204',
			branchId: 'br_adm',
			vehicle: 'سيارة',
			capacity: 14,
			status: 'busy',
			lat: 30.0462,
			lng: 31.2415,
			zone: 'وسط البلد',
			lastPingAt: now - 3 * MINUTE_MS,
			createdAt: now - 170 * DAY_MS
		},
		{
			id: 'cr_ali',
			code: 'CR-05',
			name: 'علي حسن',
			phone: '0111 111 2205',
			branchId: 'br_dor',
			vehicle: 'دراجة نارية',
			capacity: 10,
			status: 'available',
			lat: 31.2158,
			lng: 29.9465,
			zone: 'سموحة',
			lastPingAt: now - 5 * MINUTE_MS,
			createdAt: now - 160 * DAY_MS
		},
		{
			id: 'cr_hussam',
			code: 'CR-06',
			name: 'حسام كريم',
			phone: '0111 111 2206',
			branchId: 'br_kdh',
			vehicle: 'دراجة نارية',
			capacity: 10,
			status: 'available',
			lat: 30.9712,
			lng: 31.1655,
			zone: 'المحلة الكبرى',
			lastPingAt: now - 7 * MINUTE_MS,
			createdAt: now - 150 * DAY_MS
		},
		{
			id: 'cr_jasim',
			code: 'CR-07',
			name: 'محمد سعيد',
			phone: '0111 111 2207',
			branchId: 'br_bsr',
			vehicle: 'سيارة',
			capacity: 12,
			status: 'available',
			lat: 29.9948,
			lng: 31.147,
			zone: 'الهرم',
			lastPingAt: now - 8 * HOUR_MS,
			createdAt: now - 140 * DAY_MS
		},
		{
			id: 'cr_youssef',
			code: 'CR-09',
			name: 'يوسف شعبان',
			phone: '0111 111 2209',
			branchId: 'br_krd',
			vehicle: 'دراجة نارية',
			capacity: 10,
			status: 'busy',
			lat: 30.0568,
			lng: 31.3318,
			zone: 'مدينة نصر',
			lastPingAt: now - 5 * MINUTE_MS,
			createdAt: now - 120 * DAY_MS
		},
		{
			id: 'cr_haider',
			code: 'CR-08',
			name: 'هيثم عباس',
			phone: '0111 111 2208',
			branchId: 'br_njf',
			vehicle: 'سيارة',
			capacity: 10,
			status: 'available',
			lat: 0,
			lng: 0,
			zone: 'العجمي',
			lastPingAt: now - 26 * HOUR_MS,
			createdAt: now - 130 * DAY_MS
		},
		{
			id: 'cr_mostafa',
			code: 'CR-10',
			name: 'مصطفى فتحي',
			phone: '0111 111 2210',
			branchId: 'br_adm',
			vehicle: 'دراجة نارية',
			capacity: 12,
			status: 'available',
			lat: 29.9608,
			lng: 31.2589,
			zone: 'المعادي',
			lastPingAt: now - 3 * MINUTE_MS,
			createdAt: now - 110 * DAY_MS
		},
		{
			id: 'cr_tarek',
			code: 'CR-11',
			name: 'طارق سليم',
			phone: '0111 111 2211',
			branchId: 'br_adm',
			vehicle: 'دراجة نارية',
			capacity: 10,
			status: 'available',
			lat: 30.06,
			lng: 31.22,
			zone: 'الزمالك',
			lastPingAt: now - 1 * MINUTE_MS,
			createdAt: now - 105 * DAY_MS
		},
		{
			id: 'cr_islam',
			code: 'CR-12',
			name: 'إسلام جابر',
			phone: '0111 111 2212',
			branchId: 'br_adm',
			vehicle: 'سيارة',
			capacity: 14,
			status: 'available',
			lat: 30.09,
			lng: 31.245,
			zone: 'شبرا',
			lastPingAt: now - 7 * MINUTE_MS,
			createdAt: now - 95 * DAY_MS
		},
		{
			id: 'cr_amr',
			code: 'CR-13',
			name: 'عمرو حسن',
			phone: '0111 111 2213',
			branchId: 'br_krd',
			vehicle: 'دراجة نارية',
			capacity: 10,
			status: 'busy',
			lat: 30.1,
			lng: 31.34,
			zone: 'مصر الجديدة',
			lastPingAt: now - 4 * MINUTE_MS,
			createdAt: now - 90 * DAY_MS
		},
		{
			id: 'cr_sayed',
			code: 'CR-14',
			name: 'سيد بدر',
			phone: '0111 111 2214',
			branchId: 'br_dor',
			vehicle: 'دراجة نارية',
			capacity: 10,
			status: 'busy',
			lat: 31.219,
			lng: 29.942,
			zone: 'سيدي جابر',
			lastPingAt: now - 2 * MINUTE_MS,
			createdAt: now - 85 * DAY_MS
		},
		{
			id: 'cr_ramadan',
			code: 'CR-15',
			name: 'رمضان عبد الله',
			phone: '0111 111 2215',
			branchId: 'br_njf',
			vehicle: 'سيارة',
			capacity: 12,
			status: 'busy',
			lat: 31.13,
			lng: 29.83,
			zone: 'العجمي',
			lastPingAt: now - 6 * MINUTE_MS,
			createdAt: now - 80 * DAY_MS
		}
	];
	await insertRows(db, t.couriers, courierRows);
	const courierById = new Map(courierRows.map((c) => [c.id, c]));
	const couriersByBranch = new Map<string, (typeof courierRows)[number][]>();
	for (const c of courierRows) {
		const list = couriersByBranch.get(c.branchId) ?? [];
		list.push(c);
		couriersByBranch.set(c.branchId, list);
	}

	const merchantRows: (typeof t.merchants.$inferInsert)[] = [
		{
			id: 'm_rahma',
			code: 'RHM',
			name: 'صيدلية الرحمة',
			contactName: 'فراس الجبوري',
			phone: '0100 555 0101',
			email: 'orders@rhma.iq',
			branchId: 'br_krd',
			creditLimit: 5000000,
			createdAt: now - 250 * DAY_MS
		},
		{
			id: 'm_aseel',
			code: 'ASL',
			name: 'متجر الأصيل',
			contactName: 'أحمد الأصيل',
			phone: '0100 555 0102',
			email: 'asl@asl-store.iq',
			branchId: 'br_krd',
			creditLimit: 3000000,
			createdAt: now - 220 * DAY_MS
		},
		{
			id: 'm_marifa',
			code: 'MKT',
			name: 'مكتبة المعرفة',
			contactName: 'سامر سعيد',
			phone: '0100 555 0103',
			email: 'mkt@mkt-lib.iq',
			branchId: 'br_mns',
			creditLimit: 2000000,
			createdAt: now - 200 * DAY_MS
		},
		{
			id: 'm_zainab',
			code: 'ZYN',
			name: 'أزياء زينب',
			contactName: 'زينب كريم',
			phone: '0100 555 0104',
			email: 'zyn@zainab-fashion.iq',
			branchId: 'br_adm',
			creditLimit: 1500000,
			createdAt: now - 180 * DAY_MS
		}
	];
	await insertRows(db, t.merchants, merchantRows);
	const merchantById = new Map(merchantRows.map((m) => [m.id, m]));

	/* ---------------------------------------------------------------- */
	/* Users, accounts, profiles                                        */
	/* ---------------------------------------------------------------- */
	type UserSeed = {
		id: string;
		name: string;
		email: string;
		role: 'admin' | 'dispatcher' | 'branch' | 'courier' | 'merchant';
		title: string;
		branchId?: string;
		courierId?: string;
		merchantId?: string;
		phone: string;
	};
	const users: UserSeed[] = [
		{
			id: 'u_zeyad',
			name: 'زياد سليم',
			email: 'zeyad@alnour.iq',
			role: 'admin',
			title: 'مدير التشغيل',
			branchId: 'br_krd',
			phone: '0100 000 1101'
		},
		{
			id: 'u_karrar',
			name: 'كريم جبار',
			email: 'dispatcher@alnour.iq',
			role: 'dispatcher',
			title: 'مسؤول التوزيع',
			branchId: 'br_krd',
			phone: '0100 000 1102'
		},
		{
			id: 'u_mariam',
			name: 'مريم عبد الرزاق',
			email: 'mariam@alnour.iq',
			role: 'branch',
			title: 'مديرة فرع الكرادة',
			branchId: 'br_krd',
			phone: '0100 000 1103'
		},
		{
			id: 'u_ahmed',
			name: 'أحمد المصري',
			email: 'ahmed@alnour.iq',
			role: 'courier',
			title: 'مندوب توصيل',
			branchId: 'br_krd',
			courierId: 'cr_ahmed',
			phone: '0111 111 2201'
		},
		{
			id: 'u_rahma',
			name: 'صيدلية الرحمة',
			email: 'rahma@alnour.iq',
			role: 'merchant',
			title: 'تاجر',
			branchId: 'br_krd',
			merchantId: 'm_rahma',
			phone: '0100 555 0101'
		}
	];
	const userDate = new Date(now - 100 * DAY_MS);
	await insertRows(
		db,
		t.user,
		users.map((u) => ({
			id: u.id,
			name: u.name,
			email: u.email,
			emailVerified: true,
			image: null,
			createdAt: userDate,
			updatedAt: new Date(now)
		}))
	);
	await insertRows(
		db,
		t.account,
		users.map((u) => ({
			id: `acc_${u.id}`,
			accountId: u.id,
			providerId: 'credential',
			userId: u.id,
			password: passwordHash,
			createdAt: userDate,
			updatedAt: new Date(now)
		}))
	);
	await insertRows(
		db,
		t.profiles,
		users.map((u) => ({
			id: `prof_${u.id}`,
			userId: u.id,
			role: u.role,
			displayName: u.name,
			title: u.title,
			branchId: u.branchId ?? null,
			courierId: u.courierId ?? null,
			merchantId: u.merchantId ?? null,
			isActive: true,
			createdAt: now - 100 * DAY_MS
		}))
	);

	/* ---------------------------------------------------------------- */
	/* Notification templates + notification helpers                    */
	/* ---------------------------------------------------------------- */
	await insertRows(
		db,
		t.notificationTemplates,
		NOTIFICATION_TEMPLATES.map((tpl) => ({
			key: tpl.key,
			name: tpl.name,
			channel: tpl.channel,
			body: tpl.body,
			active: true,
			createdAt: now - 200 * DAY_MS,
			updatedAt: now - 200 * DAY_MS
		}))
	);

	/* ---------------------------------------------------------------- */
	/* Shipments                                                        */
	/* ---------------------------------------------------------------- */
	const firstNames = [
		'علي',
		'حسين',
		'مريم',
		'زينب',
		'أحمد',
		'فاطمة',
		'كرار',
		'نور',
		'سجاد',
		'رقية',
		'مصطفى',
		'هدى',
		'جاسم',
		'سارة',
		'عباس',
		'ليلى',
		'محمد',
		'آية',
		'حيدر',
		'شهد'
	];
	const lastNames = [
		'الجبوري',
		'الموسوي',
		'السعدي',
		'العبيدي',
		'الكعبي',
		'الزيدي',
		'الحسني',
		'التميمي',
		'الشمري',
		'الخفاجي',
		'الالقاهرةي',
		'العزاوي',
		'الربيعي',
		'الطائي'
	];
	const streets = [
		'شارع 62',
		'شارع الربيع',
		'شارع القاهرة',
		'شارع 14 رمضان',
		'شارع المتنبي',
		'شارع فلسطين',
		'شارع 60',
		'شارع الإمام علي',
		'شارع الكندي',
		'شارع الأندلس'
	];
	const landmarks = [
		'قرب الجامع',
		'مقابل الصيدلية',
		'خلف المخبز',
		'بناية الأمل',
		'قرب المدرسة',
		'مجمع النور',
		'قرب السوق',
		'عمارة الرافدين'
	];

	const baghdadBranches: { id: string; weight: number }[] = [
		{ id: 'br_krd', weight: 0.38 },
		{ id: 'br_mns', weight: 0.22 },
		{ id: 'br_adm', weight: 0.14 },
		{ id: 'br_dor', weight: 0.13 },
		{ id: 'br_kdh', weight: 0.13 }
	];
	const areasByBranch = new Map<string, AreaSeed[]>();
	for (const a of areaSeeds) {
		const list = areasByBranch.get(a.branchId) ?? [];
		list.push(a);
		areasByBranch.set(a.branchId, list);
	}
	const pickBranch = (): string => {
		const r = rand();
		let acc = 0;
		for (const b of baghdadBranches) {
			acc += b.weight;
			if (r <= acc) return b.id;
		}
		return 'br_krd';
	};
	const merchantsWeighted: { id: string; w: number }[] = [
		{ id: 'm_rahma', w: 0.4 },
		{ id: 'm_aseel', w: 0.25 },
		{ id: 'm_marifa', w: 0.2 },
		{ id: 'm_zainab', w: 0.15 }
	];
	const pickMerchant = (): (typeof merchantRows)[number] => {
		const r = rand();
		let acc = 0;
		for (const m of merchantsWeighted) {
			acc += m.w;
			if (r <= acc) return merchantById.get(m.id)!;
		}
		return merchantById.get('m_rahma')!;
	};

	const statusPlan: ShipmentStatus[] = [
		...Array<ShipmentStatus>(140).fill('delivered'),
		...Array<ShipmentStatus>(18).fill('out_for_delivery'),
		...Array<ShipmentStatus>(7).fill('failed_delivery'),
		...Array<ShipmentStatus>(4).fill('returned_to_branch'),
		...Array<ShipmentStatus>(4).fill('out_for_return'),
		...Array<ShipmentStatus>(8).fill('returned'),
		...Array<ShipmentStatus>(8).fill('in_transit'),
		...Array<ShipmentStatus>(6).fill('arrived_branch'),
		...Array<ShipmentStatus>(8).fill('at_branch'),
		...Array<ShipmentStatus>(4).fill('picked_up'),
		...Array<ShipmentStatus>(5).fill('registered'),
		...Array<ShipmentStatus>(4).fill('cancelled')
	];

	type ShipSeed = typeof t.shipments.$inferInsert;
	type EventSeed = typeof t.shipmentEvents.$inferInsert;
	const shipmentRows: ShipSeed[] = [];
	const eventRows: EventSeed[] = [];
	const usedTokens = new Set<string>();
	let codeCounter = 100;

	const cov = (shipment: ShipSeed) => ({
		code: shipment.code,
		recipient: shipment.recipientName,
		merchant: merchantById.get(shipment.merchantId)!.name,
		amount: shipment.codAmount,
		fee: shipment.totalFee,
		token: shipment.trackingToken,
		time: formatDateTime(shipment.createdAt),
		area: areaById.get(shipment.areaId)!.name,
		phone: '0100 000 1000'
	});

	const inTransitLinehaulIdx: number[] = [];
	const loadingLinehaulIdx: number[] = [];

	for (let i = 0; i < statusPlan.length; i++) {
		const status = statusPlan[i];
		let destBranchId: string;
		let merchant: (typeof merchantRows)[number];
		let forcedCourierId: string | null = null;
		const isTodayDelivery = status === 'delivered' && i < 10;
		const isAhmedTask = status === 'out_for_delivery' && i - 140 < 4;

		if (isTodayDelivery || isAhmedTask) {
			merchant = merchantById.get('m_rahma')!;
			destBranchId = 'br_krd';
			forcedCourierId = 'cr_ahmed';
		} else {
			merchant = pickMerchant();
			const r = rand();
			if (r < 0.05) destBranchId = 'br_bsr';
			else if (r < 0.08) destBranchId = 'br_njf';
			else destBranchId = pickBranch();
		}
		if (destBranchId === 'br_bsr' || destBranchId === 'br_njf') {
			if (merchant.branchId !== 'br_krd') merchant = merchantById.get('m_rahma')!;
		}
		const originBranchName = merchant.branchId;
		const destAreas = areasByBranch.get(destBranchId)!;
		const area =
			isTodayDelivery || isAhmedTask
				? rand() < 0.6
					? areaById.get('ar_krd')!
					: areaById.get('ar_jad')!
				: pick(destAreas);

		const weightGrams = pick([500, 750, 1000, 1000, 1200, 1500, 2000, 2500, 3000]);
		// most parcels in this business carry cash on delivery, and a merchant whose
		// delivered parcels are all zero-COD cannot produce a payable settlement at all
		const codAmount = rand() < 0.12 ? 0 : 150 + int(0, 18) * 250;
		const quote = calculateQuote({
			rate: { ...area, weightIncludedG: 1000 },
			codAmount,
			weightGrams
		});
		const deliveryFee = quote.baseFee + quote.weightFee;

		let createdAt: number;
		let span: number;
		if (isTodayDelivery) {
			const avail = Math.max(20 * MINUTE_MS, now - todayStart - 15 * MINUTE_MS);
			createdAt = todayStart + Math.floor(avail * (0.15 + 0.5 * (i / 10)));
			span = Math.max(15 * MINUTE_MS, Math.floor((now - createdAt) * 0.6));
		} else if (status === 'delivered') {
			createdAt = now - int(1, 13) * DAY_MS - int(0, 18) * HOUR_MS;
			span = int(4, 26) * HOUR_MS;
		} else if (status === 'registered') {
			createdAt = now - int(15, 220) * MINUTE_MS;
			span = 0;
		} else if (status === 'picked_up') {
			createdAt = now - int(2, 9) * HOUR_MS;
			span = int(30, 120) * MINUTE_MS;
		} else if (status === 'at_branch') {
			createdAt = now - int(4, 20) * HOUR_MS;
			span = int(1, 4) * HOUR_MS;
		} else if (status === 'in_transit') {
			createdAt = now - int(10, 16) * HOUR_MS;
			span = int(3, 5) * HOUR_MS;
		} else if (status === 'arrived_branch') {
			createdAt = now - int(15, 26) * HOUR_MS;
			span = int(8, 14) * HOUR_MS;
		} else if (status === 'out_for_delivery') {
			createdAt = now - int(6, 22) * HOUR_MS;
			span = int(3, 8) * HOUR_MS;
		} else if (status === 'failed_delivery') {
			createdAt = now - int(9, 30) * HOUR_MS;
			span = int(5, 12) * HOUR_MS;
		} else if (status === 'returned_to_branch') {
			createdAt = now - int(20, 40) * HOUR_MS;
			span = int(12, 22) * HOUR_MS;
		} else if (status === 'out_for_return') {
			createdAt = now - int(26, 48) * HOUR_MS;
			span = int(18, 32) * HOUR_MS;
		} else if (status === 'returned') {
			createdAt = now - int(40, 96) * HOUR_MS;
			span = int(30, 60) * HOUR_MS;
		} else {
			createdAt = now - int(1, 5) * DAY_MS - int(0, 20) * HOUR_MS;
			span = int(20, 90) * MINUTE_MS;
		}
		const lastChangeAt = Math.min(now - 6 * MINUTE_MS, createdAt + span);

		let token = tokenFrom();
		while (usedTokens.has(token)) token = tokenFrom();
		usedTokens.add(token);

		const codePrefix = 'EG';
		codeCounter += 1;
		const code = `${codePrefix}-${pad(codeCounter, 6)}`;
		const recipientName = `${pick(firstNames)} ${pick(lastNames)}`;
		const recipientPhone = `010 ${pad(int(1000, 9999), 4)} ${pad(int(1000, 9999), 4)}`;
		const recipientAddress = `${area.name}، ${pick(streets)}، ${pick(landmarks)}`;

		let courierId: string | null = null;
		if (
			[
				'out_for_delivery',
				'delivered',
				'failed_delivery',
				'returned_to_branch',
				'out_for_return'
			].includes(status)
		) {
			if (forcedCourierId) courierId = forcedCourierId;
			else {
				const list = couriersByBranch.get(destBranchId)!;
				const nonAhmed = list.filter((c) => c.id !== 'cr_ahmed');
				const pool = nonAhmed.length ? nonAhmed : list;
				courierId = pool[i % pool.length].id;
			}
		}
		const courier = courierId ? courierById.get(courierId)! : null;

		const failureReasons = [
			'المستلم غير موجود في العنوان',
			'رفض المستلم استلام الشحنة',
			'الهاتف مغلق ولم يتم الرد',
			'العنوان غير كامل'
		];
		const failureReason = [
			'failed_delivery',
			'returned_to_branch',
			'out_for_return',
			'returned'
		].includes(status)
			? failureReasons[i % failureReasons.length]
			: null;

		const shipment: ShipSeed = {
			id: `sh_${pad(i + 1, 4)}`,
			code,
			trackingToken: token,
			merchantId: merchant.id,
			orderRef: `${merchant.code}-${pad(5000 + i, 5)}`,
			branchId: originBranchName,
			destBranchId,
			areaId: area.id,
			recipientName,
			recipientPhone,
			recipientAddress,
			codAmount,
			deliveryFee,
			codFee: quote.codFee,
			returnFee: quote.returnFee,
			totalFee: deliveryFee + quote.codFee,
			weightGrams,
			status,
			assignedCourierId: courierId,
			linehaulId: null,
			attempts:
				status === 'delivered'
					? rand() < 0.15
						? 2
						: 1
					: status === 'failed_delivery'
						? 1
						: failureReason && status !== 'returned'
							? 2
							: 0,
			failureReason,
			idempotencyKey: `seed-${i + 1}`,
			createdBy: 'seed',
			createdAt,
			pickedUpAt: null,
			deliveredAt: status === 'delivered' ? lastChangeAt : null,
			statusChangedAt: lastChangeAt,
			updatedAt: lastChangeAt
		};
		if (status === 'in_transit') inTransitLinehaulIdx.push(shipmentRows.length);
		if (status === 'at_branch' || status === 'picked_up')
			loadingLinehaulIdx.push(shipmentRows.length);
		shipmentRows.push(shipment);

		/* Build status history chain */
		const inter = originBranchName !== destBranchId;
		const chain: ShipmentStatus[] = [];
		if (status === 'cancelled') {
			chain.push('registered', 'cancelled');
		} else {
			chain.push('registered');
		}
		if (status !== 'registered' && status !== 'cancelled') {
			if (status === 'picked_up') {
				chain.push('picked_up');
			} else if (status === 'at_branch') {
				chain.push('picked_up', 'at_branch');
			} else if (status === 'in_transit') {
				chain.push('picked_up', 'at_branch', 'in_transit');
			} else if (status === 'arrived_branch') {
				chain.push('picked_up', 'at_branch', 'in_transit', 'arrived_branch');
			} else if (status === 'returned') {
				chain.push(
					'picked_up',
					'at_branch',
					'out_for_delivery',
					'returned_to_branch',
					'out_for_return',
					'returned'
				);
			} else {
				// out_for_delivery, delivered, failed, returned_to_branch, out_for_return
				if (inter)
					chain.push('picked_up', 'at_branch', 'in_transit', 'arrived_branch', 'out_for_delivery');
				else chain.push('picked_up', 'at_branch', 'out_for_delivery');
				if (status === 'delivered') chain.push('delivered');
				else if (status === 'failed_delivery') chain.push('failed_delivery');
				else if (status === 'returned_to_branch')
					chain.push('failed_delivery', 'returned_to_branch');
				else if (status === 'out_for_return') {
					if (i % 2 === 0) chain.push('failed_delivery', 'returned_to_branch', 'out_for_return');
					else chain.push('failed_delivery', 'out_for_return');
				}
			}
		}
		if (chain.includes('picked_up')) shipment.pickedUpAt = null;
		const chainFinalIndex = chain.length - 1;
		const eventSpanStart = createdAt;
		const eventSpanEnd = lastChangeAt;
		for (let h = 0; h < chain.length; h++) {
			const st = chain[h];
			const at =
				h === 0
					? eventSpanStart
					: h === chainFinalIndex
						? eventSpanEnd
						: Math.round(
								eventSpanStart +
									((eventSpanEnd - eventSpanStart) * h) / Math.max(1, chainFinalIndex)
							);
			const from = h === 0 ? null : chain[h - 1];
			let actorId: string | null = null;
			let actorName = 'النظام';
			let actorRole = 'system';
			let note = '';
			if (st === 'registered') {
				actorName = merchant.name;
				actorId = merchant.id;
				actorRole = 'merchant';
				note = `طلب من ${merchant.name}`;
			} else if (st === 'picked_up') {
				actorName = merchant.contactName;
				actorId = merchant.id;
				actorRole = 'merchant';
				note = 'استلام من التاجر';
			} else if (st === 'at_branch' || st === 'arrived_branch') {
				const br =
					st === 'at_branch'
						? branchRows.find((b) => b.id === originBranchName)!
						: branchRows.find((b) => b.id === destBranchId)!;
				actorName = br.managerName;
				actorRole = 'branch';
				note = st === 'at_branch' ? 'وصل الفرع' : 'وصل فرع الوجهة';
			} else if (st === 'in_transit') {
				actorName = 'كرار جبار';
				actorId = 'u_karrar';
				actorRole = 'dispatcher';
				note = 'تحميل على النقلة';
			} else if (st === 'out_for_delivery') {
				actorName = courier?.name ?? 'المندوب';
				actorId = courierId;
				actorRole = 'courier';
				note = 'خرج مع المندوب';
				if (!shipment.pickedUpAt) shipment.pickedUpAt = null;
			} else if (st === 'delivered') {
				actorName = courier?.name ?? 'المندوب';
				actorId = courierId;
				actorRole = 'courier';
				note = 'تم التحصيل والتسليم';
			} else if (st === 'failed_delivery') {
				actorName = courier?.name ?? 'المندوب';
				actorId = courierId;
				actorRole = 'courier';
				note = failureReason ?? '';
			} else if (st === 'returned_to_branch') {
				actorName = courier?.name ?? 'المندوب';
				actorId = courierId;
				actorRole = 'courier';
				note = 'إعادة الشحنة إلى الفرع';
			} else if (st === 'out_for_return') {
				actorName = courier?.name ?? 'المندوب';
				actorId = courierId;
				actorRole = 'courier';
				note = 'في طريق الإرجاع للتاجر';
			} else if (st === 'returned') {
				const br = branchRows.find((b) => b.id === destBranchId)!;
				actorName = br.managerName;
				actorRole = 'branch';
				note = 'تم الإرجاع إلى التاجر';
			} else if (st === 'cancelled') {
				actorName = merchant.contactName;
				actorId = merchant.id;
				actorRole = 'merchant';
				note = 'إلغاء الطلب';
			}
			if (st === 'picked_up' || st === 'at_branch') {
				if (shipment.pickedUpAt == null && st === 'picked_up') {
					shipment.pickedUpAt = at;
				}
			}
			eventRows.push({
				id: `evt_sh${pad(i + 1, 4)}_${h}`,
				shipmentId: shipment.id,
				type: st,
				fromStatus: from,
				toStatus: st,
				actorId,
				actorName,
				actorRole,
				branchId:
					st === 'registered'
						? originBranchName
						: st === 'delivered' || st === 'failed_delivery'
							? destBranchId
							: st === 'at_branch' || st === 'picked_up'
								? originBranchName
								: null,
				courierId: actorRole === 'courier' ? courierId : null,
				note,
				payload: null,
				createdAt: at
			});
		}
		if (!chain.includes('picked_up')) shipment.pickedUpAt = null;
	}

	/* Override linehaul in-transit shipments: Baghdad → Basra on LH-0412 */
	const lh0412Id = 'lh_0412';
	for (const idx of inTransitLinehaulIdx) {
		const sh = shipmentRows[idx];
		sh.merchantId = merchantById.get('m_rahma')!.id;
		sh.orderRef = `RHM-${pad(6000 + idx, 5)}`;
		sh.branchId = 'br_krd';
		sh.destBranchId = 'br_bsr';
		sh.areaId = 'ar_bsr';
		const area = areaById.get('ar_bsr')!;
		const quote = calculateQuote({
			rate: { ...area, weightIncludedG: 1000 },
			codAmount: sh.codAmount!,
			weightGrams: sh.weightGrams!
		});
		sh.deliveryFee = quote.baseFee + quote.weightFee;
		sh.codFee = quote.codFee;
		sh.returnFee = quote.returnFee;
		sh.totalFee = sh.deliveryFee + sh.codFee;
		sh.recipientAddress = `الجيزة، ${pick(streets)}، ${pick(landmarks)}`;
		sh.linehaulId = lh0412Id;
		sh.assignedCourierId = null;
		// adjust events: initial registered actor merchant stayed m_rahma? fix merchant name
		for (const ev of eventRows) {
			if (
				ev.shipmentId === sh.id &&
				(ev.toStatus === 'registered' || ev.toStatus === 'picked_up')
			) {
				ev.actorName = 'صيدلية الرحمة';
			}
		}
	}

	/* Override loading linehaul fixes: take 5 at_branch / picked_up shipments to Najaf from Baghdad */
	const loadingIdx = loadingLinehaulIdx.slice(0, 5);
	for (const idx of loadingIdx) {
		const sh = shipmentRows[idx];
		sh.merchantId = 'm_rahma';
		sh.orderRef = `RHM-${pad(7000 + idx, 5)}`;
		sh.branchId = 'br_krd';
		sh.destBranchId = 'br_njf';
		sh.areaId = 'ar_njf';
		const area = areaById.get('ar_njf')!;
		const quote = calculateQuote({
			rate: { ...area, weightIncludedG: 1000 },
			codAmount: sh.codAmount!,
			weightGrams: sh.weightGrams!
		});
		sh.deliveryFee = quote.baseFee + quote.weightFee;
		sh.codFee = quote.codFee;
		sh.returnFee = quote.returnFee;
		sh.totalFee = sh.deliveryFee + sh.codFee;
		sh.recipientAddress = `الإسكندرية، ${pick(streets)}، ${pick(landmarks)}`;
		sh.linehaulId = 'lh_0413';
		sh.assignedCourierId = null;
	}
	const loadingLinehaulSet = new Set(loadingIdx);

	await insertRows(db, t.shipments, shipmentRows);
	console.log(`[seed] inserting ${eventRows.length} shipment events`);
	await insertRows(db, t.shipmentEvents, eventRows);

	/* ---------------------------------------------------------------- */
	/* Ledger: chart of accounts + opening capital                      */
	/* ---------------------------------------------------------------- */
	await insertRows(
		db,
		t.accounts,
		CHART_OF_ACCOUNTS.map((a) => ({
			code: a.code,
			name: a.name,
			type: a.type,
			normalSide: a.normalSide,
			isActive: true
		}))
	);
	const openingByBranch: Record<string, number> = {
		br_krd: 6_000_000,
		br_mns: 2_000_000,
		br_adm: 1_500_000,
		br_dor: 1_000_000,
		br_kdh: 1_000_000,
		br_bsr: 1_000_000,
		br_njf: 1_000_000
	};
	for (const [branchId, amount] of Object.entries(openingByBranch)) {
		await postJournal(db, {
			description: `رأس المال الافتتاحي — ${branchRows.find((b) => b.id === branchId)!.name}`,
			refType: 'opening',
			refId: branchId,
			branchId,
			postedBy: 'system',
			postedAt: now - 60 * DAY_MS,
			lines: [
				{ accountCode: '1010', debit: amount, credit: 0, branchId, memo: 'رصيد افتتاحي' },
				{ accountCode: '3010', debit: 0, credit: amount, branchId, memo: 'رأس المال' }
			]
		});
	}

	/* Delivered shipments → journal entries + courier handovers */
	const delivered = shipmentRows
		.filter((s) => s.status === 'delivered')
		.sort((a, b) => (a.deliveredAt ?? 0) - (b.deliveredAt ?? 0));
	const custody = new Map<string, { amount: number; count: number }>();
	const courierFeeFor = (destBranchId: string): number =>
		destBranchId === 'br_bsr' || destBranchId === 'br_njf' ? 1500 : 1000;
	const deliveryCountByDest = new Map<string, number>();

	for (const sh of delivered) {
		const courierId = sh.assignedCourierId!;
		const courier = courierById.get(courierId)!;
		const fee = courierFeeFor(sh.destBranchId);
		const lines = buildDeliveryLines({
			cod: sh.codAmount!,
			deliveryFee: sh.deliveryFee!,
			codFee: sh.codFee!,
			courierFee: fee,
			merchantId: sh.merchantId,
			courierId,
			branchId: sh.destBranchId,
			code: sh.code
		});
		await postJournal(db, {
			description: `تسليم الشحنة ${sh.code} — ${sh.recipientName}`,
			refType: 'shipment_delivery',
			refId: sh.id,
			branchId: sh.destBranchId,
			postedBy: courier.name,
			postedAt: sh.deliveredAt ?? now,
			lines
		});
		const cur = custody.get(courierId) ?? { amount: 0, count: 0 };
		cur.amount += sh.codAmount!;
		cur.count += 1;
		custody.set(courierId, cur);
		deliveryCountByDest.set(sh.destBranchId, (deliveryCountByDest.get(sh.destBranchId) ?? 0) + 1);

		/* Hand cash to the branch every 4th delivery (leave the newest deliveries in custody). */
		if (cur.count >= 4 && cur.amount > 0) {
			const handover = Math.floor((cur.amount * 0.8) / 1000) * 1000;
			if (handover >= 1000) {
				await postJournal(db, {
					description: `توريد عهدة نقدية من المندوب ${courier.name}`,
					refType: 'courier_handover',
					refId: courierId,
					branchId: courier.branchId,
					postedBy: 'system',
					postedAt: (sh.deliveredAt ?? now) + 30 * MINUTE_MS,
					lines: buildHandoverLines({ amount: handover, courierId, branchId: courier.branchId })
				});
				cur.amount -= handover;
				cur.count = 0;
				custody.set(courierId, cur);
			}
		}
	}

	/* Return fee postings for returned shipments */
	for (const sh of shipmentRows.filter((s) => s.status === 'returned')) {
		const lines = buildReturnLines({
			returnFee: sh.returnFee ?? 0,
			merchantId: sh.merchantId,
			branchId: sh.destBranchId,
			code: sh.code
		});
		if (lines.length) {
			await postJournal(db, {
				description: `أجرة إرجاع الشحنة ${sh.code}`,
				refType: 'shipment_return',
				refId: sh.id,
				branchId: sh.destBranchId,
				postedBy: 'system',
				postedAt: sh.statusChangedAt,
				lines
			});
		}
	}

	/* Wage payout for one courier (demonstrates 2020 activity) */
	await postJournal(db, {
		description: 'صرف أجور أسبوعية — حسن عبد الله',
		refType: 'courier_wage',
		refId: 'cr_hasan',
		branchId: 'br_krd',
		postedBy: 'زيد سليم',
		postedAt: now - 2 * DAY_MS,
		lines: [
			{
				accountCode: '2020',
				debit: 25_000,
				credit: 0,
				branchId: 'br_krd',
				partyType: 'courier',
				partyId: 'cr_hasan',
				memo: 'صرف أجور'
			},
			{
				accountCode: '1010',
				debit: 0,
				credit: 25_000,
				branchId: 'br_krd',
				partyType: 'courier',
				partyId: 'cr_hasan',
				memo: 'صرف أجور'
			}
		]
	});

	/* ---------------------------------------------------------------- */
	/* Linehauls                                                        */
	/* ---------------------------------------------------------------- */
	await insertRows(db, t.linehauls, [
		{
			id: lh0412Id,
			code: 'LH-0412',
			originBranchId: 'br_krd',
			destBranchId: 'br_bsr',
			truckPlate: 'BG-4471',
			truckMake: 'مرسيدس أكتروس',
			driverName: 'علي كاظم',
			sealNo: 'SL-90218',
			status: 'in_transit',
			capacity: 90,
			departedAt: now - 6 * HOUR_MS,
			expectedArrivalAt: now + 4 * HOUR_MS,
			arrivedAt: null,
			closedAt: null,
			createdByName: 'كرار جبار',
			createdAt: now - 8 * HOUR_MS
		},
		{
			id: 'lh_0413',
			code: 'LH-0413',
			originBranchId: 'br_krd',
			destBranchId: 'br_njf',
			truckPlate: 'BG-2280',
			truckMake: 'مان',
			driverName: 'حيدر عبد الأمير',
			sealNo: 'SL-90231',
			status: 'loading',
			capacity: 70,
			departedAt: null,
			expectedArrivalAt: now + 10 * HOUR_MS,
			arrivedAt: null,
			closedAt: null,
			createdByName: 'كرار جبار',
			createdAt: now - 2 * HOUR_MS
		}
	]);
	const lhItemRows: (typeof t.linehaulShipments.$inferInsert)[] = [];
	for (const idx of inTransitLinehaulIdx) {
		lhItemRows.push({
			linehaulId: lh0412Id,
			shipmentId: shipmentRows[idx].id,
			loaded: true,
			loadedAt: now - 7 * HOUR_MS,
			loadedBy: 'كرار جبار'
		});
	}
	for (const idx of loadingIdx) {
		const loaded = loadingLinehaulSet.has(idx) && (idx % 2 === 0 || idx === loadingIdx[0]);
		lhItemRows.push({
			linehaulId: 'lh_0413',
			shipmentId: shipmentRows[idx].id,
			loaded,
			loadedAt: loaded ? now - 90 * MINUTE_MS : null,
			loadedBy: loaded ? 'كرار جبار' : null
		});
	}
	await insertRows(db, t.linehaulShipments, lhItemRows);
	await insertRows(db, t.linehaulEvents, [
		{
			id: 'lhe_1',
			linehaulId: lh0412Id,
			kind: 'done',
			title: 'إنشاء النقلة',
			note: 'من فرع الكرادة إلى فرع الجيزة',
			actorName: 'كرار جبار',
			occurredAt: now - 8 * HOUR_MS
		},
		{
			id: 'lhe_2',
			linehaulId: lh0412Id,
			kind: 'done',
			title: 'تحميل الشحنة',
			note: `${inTransitLinehaulIdx.length} شحنات على الشاحنة BG-4471`,
			actorName: 'كرار جبار',
			occurredAt: now - 7 * HOUR_MS
		},
		{
			id: 'lhe_3',
			linehaulId: lh0412Id,
			kind: 'done',
			title: 'ختم الحاوية',
			note: 'رقم الختم SL-90218',
			actorName: 'كرار جبار',
			occurredAt: now - 6.8 * HOUR_MS
		},
		{
			id: 'lhe_4',
			linehaulId: lh0412Id,
			kind: 'now',
			title: 'في الطريق إلى الجيزة',
			note: 'المسافة المتبقية نحو 380 كم',
			actorName: 'علي كاظم',
			occurredAt: now - 6 * HOUR_MS
		},
		{
			id: 'lhe_5',
			linehaulId: lh0412Id,
			kind: 'pending',
			title: 'الوصول المتوقع',
			note: 'فرع الجيزة — تفريغ الشحنة ومطابقة المانيفست',
			actorName: '',
			occurredAt: now + 4 * HOUR_MS
		},
		{
			id: 'lhe_6',
			linehaulId: 'lh_0413',
			kind: 'done',
			title: 'إنشاء النقلة',
			note: 'من فرع الكرادة إلى فرع الإسكندرية',
			actorName: 'كرار جبار',
			occurredAt: now - 2 * HOUR_MS
		},
		{
			id: 'lhe_7',
			linehaulId: 'lh_0413',
			kind: 'now',
			title: 'جاري التحميل',
			note: 'الشاحنة BG-2280 عند بوابة الفرع',
			actorName: 'كرار جبار',
			occurredAt: now - 90 * MINUTE_MS
		},
		{
			id: 'lhe_8',
			linehaulId: 'lh_0413',
			kind: 'pending',
			title: 'الانطلاق',
			note: 'الوصول المتوقع بعد 10 ساعات',
			actorName: '',
			occurredAt: now + 10 * HOUR_MS
		}
	]);

	/* ---------------------------------------------------------------- */
	/* Merchant settlement (paid)                                       */
	/* ---------------------------------------------------------------- */
	const settlementCutoff = now - DAY_MS;
	const rahmaDelivered = delivered.filter(
		(s) => s.merchantId === 'm_rahma' && (s.deliveredAt ?? 0) < settlementCutoff
	);
	if (rahmaDelivered.length) {
		const codCollected = rahmaDelivered.reduce((sum, s) => sum + (s.codAmount ?? 0), 0);
		const fees = rahmaDelivered.reduce((sum, s) => sum + (s.totalFee ?? 0), 0);
		const net = codCollected - fees;
		const paidAt = now - 12 * HOUR_MS;
		const settlementId = 'stl_0001';
		const entry = await postJournal(db, {
			description: 'تسوية صيدلية الرحمة — تصفية COD واستقطاع الرسوم',
			refType: 'settlement',
			refId: settlementId,
			branchId: 'br_krd',
			postedBy: 'زيد سليم',
			postedAt: paidAt,
			lines: buildSettlementLines({
				collected: codCollected,
				fees,
				net,
				merchantId: 'm_rahma',
				branchId: 'br_krd'
			})
		});
		await insertRows(db, t.settlements, [
			{
				id: settlementId,
				code: 'STL-000001',
				merchantId: 'm_rahma',
				periodStart: Math.min(...rahmaDelivered.map((s) => s.deliveredAt ?? now)) - DAY_MS,
				periodEnd: settlementCutoff,
				shipmentCount: rahmaDelivered.length,
				codCollected,
				fees,
				priorAdjustments: 0,
				netPayable: net,
				status: 'paid',
				journalEntryId: entry.id,
				paidAt,
				createdAt: paidAt - 2 * HOUR_MS
			}
		]);
		await insertRows(
			db,
			t.settlementLines,
			rahmaDelivered.map((s, idx) => ({
				id: `sline_${idx + 1}`,
				settlementId,
				shipmentId: s.id,
				code: s.code,
				cod: s.codAmount ?? 0,
				fee: s.totalFee ?? 0,
				net: (s.codAmount ?? 0) - (s.totalFee ?? 0)
			}))
		);
	}

	/* ---------------------------------------------------------------- */
	/* Notifications + attempts                                         */
	/* ---------------------------------------------------------------- */
	const notifRows: (typeof t.notifications.$inferInsert)[] = [];
	const attemptRows: (typeof t.notificationAttempts.$inferInsert)[] = [];
	let msgSeq = 1000;
	let attemptSeq = 0;

	const addNotification = (opts: {
		shipment: ShipSeed;
		templateKey: string;
		at: number;
		statusOverride?: 'sent' | 'failed' | 'pending';
	}): void => {
		const tpl = TEMPLATE_BY_KEY[opts.templateKey];
		const cv = cov(opts.shipment);
		const vars = {
			...cv,
			reason: opts.shipment.failureReason ?? 'تعذر التسليم',
			area: areaById.get(opts.shipment.areaId)!.name
		};
		const idx = msgSeq - 1000;
		const status =
			opts.statusOverride ?? (idx % 11 === 0 ? 'pending' : idx % 9 === 0 ? 'failed' : 'sent');
		const msgId = `MSG-${msgSeq}`;
		msgSeq += 1;
		const attempts = status === 'failed' ? 2 : status === 'sent' ? 1 : 0;
		const nid = `ntf_${pad(idx, 4)}`;
		const sentAt = status === 'sent' ? opts.at + 40_000 : null;
		notifRows.push({
			id: nid,
			msgId,
			channel: tpl.channel === 'webhook' ? 'sms' : tpl.channel,
			recipient: opts.shipment.recipientPhone ?? '',
			recipientName: opts.shipment.recipientName ?? '',
			templateKey: tpl.key,
			templateName: tpl.name,
			shipmentId: opts.shipment.id,
			payload: vars,
			body: renderTemplate(tpl.body, vars),
			status,
			attempts,
			lastError: status === 'failed' ? 'الرقم غير مسجل في واتساب' : null,
			providerMessageId: status === 'sent' ? `local_${msgId.toLowerCase()}` : null,
			nextAttemptAt: status === 'pending' ? now + 5 * MINUTE_MS : null,
			createdAt: opts.at,
			sentAt
		});
		for (let a = 1; a <= attempts; a++) {
			attemptSeq += 1;
			attemptRows.push({
				id: `nat_${pad(attemptSeq, 5)}`,
				notificationId: nid,
				attemptNo: a,
				status: status === 'failed' ? 'failed' : 'sent',
				error: status === 'failed' ? 'recipient_not_on_whatsapp' : null,
				response:
					status === 'failed'
						? '{"error":{"code":131026}}'
						: '{"accepted":true,"provider":"local-simulator"}',
				createdAt: opts.at + a * 20_000
			});
		}
	};

	const templateForStatus: Partial<Record<ShipmentStatus, string>> = {
		delivered: 'shipment_delivered',
		out_for_delivery: 'shipment_out_for_delivery',
		failed_delivery: 'shipment_failed',
		in_transit: 'shipment_in_transit',
		arrived_branch: 'shipment_arrived_branch',
		returned: 'shipment_returned',
		registered: 'shipment_registered'
	};
	for (let i = 0; i < shipmentRows.length; i++) {
		const sh = shipmentRows[i];
		const status = sh.status as ShipmentStatus;
		const tplKey = templateForStatus[status];
		if (!tplKey) continue;
		if (status === 'delivered' && i % 3 !== 0) continue;
		if (status === 'out_for_delivery' && i % 2 !== 0) continue;
		if (status === 'registered' && i % 2 !== 0) continue;
		if (!tplKey) continue;
		addNotification({ shipment: sh, templateKey: tplKey, at: sh.statusChangedAt });
		if (status === 'delivered' && i % 6 === 0) {
			addNotification({
				shipment: sh,
				templateKey: 'shipment_out_for_delivery',
				at: sh.statusChangedAt - 3 * HOUR_MS
			});
		}
	}
	await insertRows(db, t.notifications, notifRows);
	await insertRows(db, t.notificationAttempts, attemptRows);

	/* ---------------------------------------------------------------- */
	/* Webhook endpoints + deliveries                                   */
	/* ---------------------------------------------------------------- */
	await insertRows(db, t.webhookEndpoints, [
		// A real receiver on this machine, so a delivery row means a request was answered. Two of
		// them: one that answers 200 and one that answers 500, so the failed, retrying and dead
		// states are exercised by the demo instead of being described by it.
		{
			id: 'wh_test_ok',
			name: 'نقطة اختبار محلية — نجاح',
			url: `${origin}/api/webhooks/echo/ok`,
			secret: 'whsec_local_ok_5f1d83c2a6',
			events: ['order.created', 'shipment.delivered', 'shipment.returned', 'shipment.failed', 'settlement.paid'],
			status: 'active',
			createdAt: now - 30 * DAY_MS,
			lastDeliveryAt: null
		},
		{
			id: 'wh_test_fail',
			name: 'نقطة اختبار محلية — فشل',
			url: `${origin}/api/webhooks/echo/fail`,
			secret: 'whsec_local_fail_7b2e94d0c3',
			events: ['shipment.delivered', 'shipment.returned'],
			status: 'active',
			createdAt: now - 30 * DAY_MS,
			lastDeliveryAt: null
		}
	]);

	/* ---------------------------------------------------------------- */
	/* API keys                                                         */
	/* ---------------------------------------------------------------- */
	const apiKeySeeds = [
		{
			id: 'key_erp',
			name: 'نظام ERP للتاجر',
			key: 'bgd_live_7f3c9a1e5b2d4c6f8a0e1b3d5f7a9c2e',
			scopes: ['orders:write', 'shipments:read', 'quotes:read'],
			status: 'active' as const,
			createdAt: now - 60 * DAY_MS,
			lastUsedAt: now - 12 * MINUTE_MS,
			revokedAt: null,
			createdBy: 'زيد سليم'
		},
		{
			id: 'key_aseel',
			name: 'تكامل متجر الأصيل',
			key: 'bgd_live_2d8b4f6a1c3e5a7c9e0b2d4f6a8c0e1b',
			scopes: ['orders:write', 'shipments:read'],
			status: 'active' as const,
			createdAt: now - 40 * DAY_MS,
			lastUsedAt: now - 2 * HOUR_MS,
			revokedAt: null,
			createdBy: 'زيد سليم'
		},
		{
			id: 'key_old',
			name: 'بوابة الشركاء القديمة',
			key: 'bgd_live_9a1c3e5b7d2f4a6c8e0b1d3f5a7c9e2b',
			scopes: ['shipments:read'],
			status: 'revoked' as const,
			createdAt: now - 120 * DAY_MS,
			lastUsedAt: now - 45 * DAY_MS,
			revokedAt: now - 30 * DAY_MS,
			createdBy: 'زيد سليم'
		}
	];
	const apiKeyRows: (typeof t.apiKeys.$inferInsert)[] = [];
	for (const k of apiKeySeeds) {
		apiKeyRows.push({
			id: k.id,
			name: k.name,
			prefix: `${k.key.slice(0, 14)}…`,
			keyHash: await sha256Hex(k.key),
			scopes: k.scopes,
			status: k.status,
			createdAt: k.createdAt,
			lastUsedAt: k.lastUsedAt,
			revokedAt: k.revokedAt,
			createdBy: k.createdBy
		});
	}
	await insertRows(db, t.apiKeys, apiKeyRows);

	/* ---------------------------------------------------------------- */
	/* Pickup requests                                                  */
	/* ---------------------------------------------------------------- */
	await insertRows(db, t.pickupRequests, [
		{
			id: 'pu_0001',
			merchantId: 'm_rahma',
			branchId: 'br_krd',
			shipmentCount: 12,
			area: 'الكرادة',
			address: 'شارع الكرادة الداخل، صيدلية الرحمة',
			windowStart: todayStart + 16 * HOUR_MS,
			windowEnd: todayStart + 18 * HOUR_MS,
			status: 'confirmed',
			note: 'يرجى إحضار أكياس تبريد',
			createdAt: now - 3 * HOUR_MS
		},
		{
			id: 'pu_0002',
			merchantId: 'm_rahma',
			branchId: 'br_krd',
			shipmentCount: 8,
			area: 'الكرادة',
			address: 'شارع الكرادة الداخل، صيدلية الرحمة',
			windowStart: todayStart + DAY_MS + 10 * HOUR_MS,
			windowEnd: todayStart + DAY_MS + 12 * HOUR_MS,
			status: 'pending',
			note: '',
			createdAt: now - 40 * MINUTE_MS
		},
		{
			id: 'pu_0003',
			merchantId: 'm_aseel',
			branchId: 'br_krd',
			shipmentCount: 20,
			area: 'الكرادة',
			address: 'شارع 62، متجر الأصيل',
			windowStart: todayStart - DAY_MS + 9 * HOUR_MS,
			windowEnd: todayStart - DAY_MS + 11 * HOUR_MS,
			status: 'completed',
			note: '',
			createdAt: now - DAY_MS - 5 * HOUR_MS
		}
	]);

	/* ---------------------------------------------------------------- */
	/* Audit events                                                     */
	/* ---------------------------------------------------------------- */
	type AuditSeed = {
		createdAt: number;
		category: 'shipment' | 'money' | 'system' | 'login';
		title: string;
		pill: 'success' | 'info' | 'change' | 'sensitive' | 'failed';
		actorName: string;
		actorRole: string;
		actorId?: string | null;
		note: string;
	};
	const audits: AuditSeed[] = [];
	// A seeded event has no origin: nobody made these requests, so the audit row says so and the
	// screen shows «—» rather than a device and an address that never existed.
	for (let i = 0; i < 14; i++) {
		const at = now - i * 5 * HOUR_MS - int(2, 50) * MINUTE_MS;
		if (i === 3 || i === 9) {
			audits.push({
				createdAt: at,
				category: 'login',
				title: 'فشل تسجيل الدخول',
				pill: 'failed',
				actorName: 'zeyad@alnour.iq',
				actorRole: 'غير مصرح',
				actorId: null,
				note: i === 3 ? 'كلمة مرور خاطئة — محاولة 2 من 3' : 'الحساب مقفل مؤقتا لمدة 15 دقيقة',
			});
		} else {
			const u = users[i % 3];
			audits.push({
				createdAt: at,
				category: 'login',
				title: 'تسجيل دخول ناجح',
				pill: 'success',
				actorName: u.name,
				actorRole: u.title,
				actorId: u.id,
				note: 'دخول إلى لوحة التشغيل',
			});
		}
	}
	const auditShipments = shipmentRows.filter((_, idx) => idx % 14 === 0);
	for (let i = 0; i < auditShipments.length; i++) {
		const sh = auditShipments[i];
		const st = sh.status as ShipmentStatus;
		const actor = sh.assignedCourierId
			? courierById.get(sh.assignedCourierId)!
			: branchRows.find((b) => b.id === sh.branchId)!;
		audits.push({
			createdAt: sh.statusChangedAt,
			category: 'shipment',
			title: `نقل الشحنة ${sh.code} إلى «${statusLabel(st)}»`,
			pill: st === 'delivered' ? 'success' : st === 'failed_delivery' ? 'failed' : 'change',
			actorName: sh.assignedCourierId
				? actor.name
				: (actor as (typeof branchRows)[number]).managerName,
			actorRole: sh.assignedCourierId ? 'مندوب توصيل' : 'مديرة فرع',
			actorId: sh.assignedCourierId ?? sh.branchId,
			note: `الشحنة ${sh.code} — ${sh.recipientName}`,
		});
	}
	audits.push(
		{
			createdAt: now - 12 * HOUR_MS,
			category: 'money',
			title: 'اعتماد تسوية صيدلية الرحمة STL-000001',
			pill: 'sensitive',
			actorName: 'زيد سليم',
			actorRole: 'مدير التشغيل',
			actorId: 'u_zeyad',
			note: 'تصفية COD واستقطاع الرسوم وترحيل القيد',
		},
		{
			createdAt: now - 3 * DAY_MS,
			category: 'system',
			title: 'تعديل تعريفة منطقة الكرادة',
			pill: 'change',
			actorName: 'زيد سليم',
			actorRole: 'مدير التشغيل',
			actorId: 'u_zeyad',
			note: 'تثبيت أجرة التوصيل الأساسية 45 ج.م وعمولة التحصيل 1%',
		},
		{
			createdAt: now - 5 * DAY_MS,
			category: 'system',
			title: 'إضافة مفتاح API — نظام ERP للتاجر',
			pill: 'sensitive',
			actorName: 'زيد سليم',
			actorRole: 'مدير التشغيل',
			actorId: 'u_zeyad',
			note: 'الصلاحيات: orders:write, shipments:read, quotes:read',
		},
		{
			createdAt: now - 30 * DAY_MS,
			category: 'system',
			title: 'إبطال مفتاح API — بوابة الشركاء القديمة',
			pill: 'sensitive',
			actorName: 'زيد سليم',
			actorRole: 'مدير التشغيل',
			actorId: 'u_zeyad',
			note: 'إبطال المفتاح bgd_live_9a1c…',
		},
		{
			createdAt: now - 18 * MINUTE_MS,
			category: 'system',
			title: 'فشل اختبار ويبهوك — مكتبة المعرفة',
			pill: 'failed',
			actorName: 'النظام',
			actorRole: 'خدمة الويبهوك',
			actorId: null,
			note: 'استجابة 500 من https://mkt-lib.iq/hooks/nour',
		},
		{
			createdAt: now - 40 * MINUTE_MS,
			category: 'system',
			title: 'إعادة إرسال إشعار SMS',
			pill: 'info',
			actorName: 'كرار جبار',
			actorRole: 'مسؤول التوزيع',
			actorId: 'u_karrar',
			note: 'إعادة محاولة تسليم رسالة',
		}
	);
	audits.sort((a, b) => a.createdAt - b.createdAt);
	const auditRows: (typeof t.auditEvents.$inferInsert)[] = audits.map((a, i) => ({
		id: `aud_${pad(i + 1, 4)}`,
		eventCode: `EVT-2026-${pad(i + 1, 4)}`,
		category: a.category,
		title: a.title,
		pill: a.pill,
		actorName: a.actorName,
		actorRole: a.actorRole,
		actorId: a.actorId ?? null,
		note: a.note,
		device: '',
		ip: '',
		beforeJson: null,
		afterJson: null,
		meta: null,
		createdAt: a.createdAt
	}));
	await insertRows(db, t.auditEvents, auditRows);

	/* Quick sanity: database is readable */
	await db.select({ n: sql<number>`count(*)` }).from(t.shipments);
	void d1;
}
