import { describe, expect, it } from 'vitest';
import { matchAddressToArea, mentionsPlace, normalizeArabic } from './address-match';
import { AREA_STREET_SEEDS } from '../db/area-streets-seed';

const streetsOf = (areaId: string) => AREA_STREET_SEEDS.filter((s) => s.areaId === areaId);
const dokki = streetsOf('ar_mns');
const nasr = streetsOf('ar_krd');
const downtown = streetsOf('ar_adm');

describe('normalizeArabic', () => {
	it('folds hamza, taa marbuta, alef maqsura and tatweel', () => {
		expect(normalizeArabic('شارع إبراهيم اللقاني')).toBe(normalizeArabic('شارع ابراهيم اللقاني'));
		expect(normalizeArabic('المحلة الكبرى')).toBe(normalizeArabic('المحله الكبري'));
		expect(normalizeArabic('مصــدق')).toBe('مصدق');
	});

	it('folds Arabic-Indic digits', () => {
		expect(normalizeArabic('شارع ٤٥')).toBe('شارع 45');
	});
});

describe('matchAddressToArea', () => {
	it('matches a full street name in the chosen area', () => {
		const m = matchAddressToArea('12 شارع مصدق، الدقي', dokki);
		expect(m.matched).toBe(true);
		expect(m.strength).toBe('full');
		expect(m.hit).toBe('شارع مصدق');
	});

	it('matches a single distinctive word, as addresses are actually written', () => {
		const m = matchAddressToArea('٣ ش العقاد بجوار الحديقة', nasr);
		expect(m.matched).toBe(true);
		expect(m.hit).toBe('عباس العقاد');
	});

	it('matches across Arabic typing variants', () => {
		expect(
			matchAddressToArea('شارع ابراهيم اللقانى، مصر الجديده', streetsOf('ar_jad')).matched
		).toBe(true);
		expect(matchAddressToArea('ميدان المساحه، الدقى', dokki).matched).toBe(true);
		expect(matchAddressToArea('شارع ٤٥، العجمي', streetsOf('ar_njf')).matched).toBe(true);
	});

	it('does not match an address from another district (Maadi priced as Dokki)', () => {
		const m = matchAddressToArea('شارع 9، المعادي', dokki);
		expect(m.matched).toBe(false);
		expect(m.unknown).toContain('معادي');
	});

	it('does not match another area\u2019s street', () => {
		expect(matchAddressToArea('عباس العقاد، مدينة نصر', dokki).matched).toBe(false);
		expect(matchAddressToArea('شارع مصدق، الدقي', nasr).matched).toBe(false);
	});

	it('an unknown street is a miss with the unknown words named, not a crash', () => {
		const m = matchAddressToArea('شارع الجمهورية الجديد بجوار السوق', dokki);
		expect(m.matched).toBe(false);
		expect(m.unknown.length).toBeGreaterThan(0);
	});

	it('a common street word alone proves nothing, the full name does', () => {
		// ميدان التحرير is downtown's; الدقي has شارع التحرير. The word تحرير alone must
		// not bind the address to Dokki — the service compares full matches across areas.
		const weak = matchAddressToArea('ميدان التحرير، وسط البلد', dokki);
		expect(weak.matched).toBe(false);
		const strong = matchAddressToArea('ميدان التحرير، وسط البلد', downtown);
		expect(strong).toMatchObject({ matched: true, strength: 'full', hit: 'ميدان التحرير' });
		// …but شارع البحر typed in full is a full match in both cities that have it.
		expect(matchAddressToArea('شارع البحر، طنطا', streetsOf('ar_shl')).strength).toBe('full');
		expect(matchAddressToArea('شارع البحر، المحلة', streetsOf('ar_kdh')).strength).toBe('full');
	});

	it('empty and generic-only addresses match nothing', () => {
		expect(matchAddressToArea('', dokki).matched).toBe(false);
		expect(matchAddressToArea('شارع، عمارة 5', dokki).matched).toBe(false);
	});

	it('every seeded area has a list to check against', () => {
		const areaIds = new Set(AREA_STREET_SEEDS.map((s) => s.areaId));
		expect(areaIds.size).toBe(12);
		for (const id of areaIds) expect(streetsOf(id).length).toBeGreaterThanOrEqual(4);
	});
});

describe('mentionsPlace', () => {
	it('names the district outright', () => {
		expect(mentionsPlace('شارع مصدق، مدينة نصر', 'مدينة نصر')).toBe(true);
		expect(mentionsPlace('12 شارع مصدق، الدقي', 'الدقي')).toBe(true);
		expect(mentionsPlace('ميدان التحرير، وسط البلد', 'وسط البلد')).toBe(true);
	});

	it('a shared street word is not the district', () => {
		expect(mentionsPlace('شارع النصر، سموحة', 'مدينة نصر')).toBe(false);
		expect(mentionsPlace('شارع مصدق، الدقي', 'مدينة نصر')).toBe(false);
	});
});
