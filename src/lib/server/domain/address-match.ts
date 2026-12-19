/**
 * Does a typed address belong to the area it was priced against?
 *
 * The area decides the fee, so the address and the area have to be able to disagree visibly. This
 * is a recall-first matcher on purpose: it says "matched" when any street or landmark the area
 * knows appears in the address, and it says nothing about whether a match means the parcel really
 * goes there. A miss is a question for the operator, not a verdict — the create screen offers to
 * add the missing street or to override with a reason, and neither is silent.
 */

const GENERIC = new Set([
	'شارع',
	'ش',
	'ميدان',
	'م',
	'حي',
	'منطقة',
	'مدينة',
	'قرية',
	'عمارة',
	'برج',
	'بجوار',
	'امام',
	'أمام',
	'خلف',
	'بعد',
	'قبل',
	'فوق',
	'تحت',
	'ال',
	'على',
	'في',
	'من',
	'الى',
	'إلى'
]);

/** Arabic that differs only in how it was typed should not decide whether an address matches. */
export function normalizeArabic(input: string): string {
	return input
		.replace(/[\u064B-\u0652\u0670\u0640]/g, '') // diacritics and tatweel
		.replace(/[أإآٱ]/g, 'ا')
		.replace(/ى/g, 'ي')
		.replace(/ؤ/g, 'و')
		.replace(/ئ/g, 'ي')
		.replace(/ة/g, 'ه')
		.replace(/[^\p{L}\p{N}\s]/gu, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.toLowerCase();
}

function tokens(input: string): string[] {
	return normalizeArabic(input)
		.split(' ')
		.filter((t) => t.length > 0 && !GENERIC.has(t));
}

export type StreetEntry = { name: string; kind: string };

export type AddressMatch = {
	matched: boolean;
	/** the entry from the area's list that the address was found to contain */
	hit: string | null;
	/** the address words the area's list does not know, for the operator to read */
	unknown: string[];
};

/**
 * A match is any distinctive word of a known street or landmark appearing in the address. Whole
 * names are matched first, then single words of three letters or more, because Egyptian addresses
 * are written as often as "٣ ش مصدق" as they are as the full street name.
 */
export function matchAddressToArea(address: string, streets: StreetEntry[]): AddressMatch {
	const addr = normalizeArabic(address);
	const addrTokens = new Set(tokens(address));
	if (!addr) return { matched: false, hit: null, unknown: [] };

	for (const entry of streets) {
		const full = normalizeArabic(entry.name);
		if (full.length >= 4 && addr.includes(full)) {
			return { matched: true, hit: entry.name, unknown: [] };
		}
	}

	for (const entry of streets) {
		const words = tokens(entry.name).filter((t) => t.length >= 3);
		const hitWord = words.find((w) => addrTokens.has(w));
		if (hitWord) return { matched: true, hit: entry.name, unknown: [] };
	}

	const known = new Set<string>();
	for (const entry of streets) for (const w of tokens(entry.name)) known.add(w);
	const unknown = [...addrTokens].filter((t) => !known.has(t) && t.length >= 3);
	return { matched: false, hit: null, unknown: unknown.slice(0, 6) };
}
