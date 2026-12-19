/**
 * Does a typed address belong to the area it was priced against?
 *
 * The area decides the fee, so the address and the area have to be able to disagree visibly.
 * This matcher is recall-first but not naive: a whole street/landmark name appearing in the
 * address is a strong ("full") match, and a single distinctive word is a weaker ("word")
 * match — unless that word is one every Egyptian city reuses (التحرير، النصر، الجيش، البحر),
 * in which case it proves nothing on its own. The service layer compares the chosen area
 * against the other areas, so "ميدان التحرير" priced as الدقي (which has شارع التحرير) is
 * still caught: وسط البلد matches it in full, الدقي only by a common word.
 *
 * A miss is a question for the operator, not a verdict on the address: the create screen
 * offers to add the missing street to the area, or to accept the address with a written
 * reason that is stored on the shipment. Nothing here refuses on its own.
 */

/**
 * Words that say "street/place" rather than naming one, in normalized form. شارع and ميدان
 * are deliberately not here: they are what separates شارع التحرير (الدقي) from
 * ميدان التحرير (وسط البلد), so dropping them would bind an address to the wrong area.
 */
const GENERIC = new Set([
	'ش',
	'طريق',
	'م',
	'حي',
	'منطقه',
	'مدينه',
	'قريه',
	'عماره',
	'برج',
	'بجوار',
	'امام',
	'خلف',
	'بعد',
	'قبل',
	'فوق',
	'تحت',
	'عند',
	'قرب',
	'ناصيه',
	'تقاطع',
	'علي',
	'في',
	'من',
	'الي',
	'الدور',
	'شقه'
]);

/**
 * Street-name words reused in almost every city. One of these alone cannot bind an address
 * to an area; the full entry name still can ("شارع البحر" in المحلة is a full match there).
 */
const COMMON = new Set([
	'تحرير',
	'نصر',
	'جيش',
	'بحر',
	'جمهوريه',
	'وحده',
	'سلام',
	'حريه',
	'استقلال',
	'ثوره',
	'محطه',
	'سوق',
	'سعيد',
	'شريف',
	'جديد',
	'جديده',
	'قديم',
	'كبير',
	'صغير'
]);

/** Arabic that differs only in how it was typed should not decide whether an address matches. */
export function normalizeArabic(input: string): string {
	return input
		.replace(/[ً-ٰٟـ]/g, '') // diacritics and tatweel
		.replace(/[أإآٱ]/g, 'ا')
		.replace(/ى/g, 'ي')
		.replace(/ؤ/g, 'و')
		.replace(/ئ/g, 'ي')
		.replace(/ة/g, 'ه')
		.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)) // Arabic-Indic digits
		.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0)) // Eastern Arabic digits
		.replace(/[^\p{L}\p{N}\s]/gu, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.toLowerCase();
}

/** Drop a leading ال so "المصدق"/"مصدق" and "النحاس"/"نحاس" are the same word. */
function canonical(token: string): string {
	return token.startsWith('ال') && token.length - 2 >= 3 ? token.slice(2) : token;
}

function tokens(input: string): string[] {
	return normalizeArabic(input)
		.split(' ')
		.filter((t) => t.length > 0 && !GENERIC.has(t))
		.map(canonical);
}

export type StreetEntry = { name: string; kind: string };

export type AddressMatch = {
	matched: boolean;
	/** 'full' = every distinctive word of the entry is in the address; 'word' = one distinctive word */
	strength: 'full' | 'word' | null;
	/** the entry from the area's list that the address was found to contain */
	hit: string | null;
	/** the address words the area's list does not know, for the operator to read */
	unknown: string[];
};

/**
 * Match an address against one area's streets/landmarks. Whole names first, then a single
 * distinctive word of four letters or more that is not a name every city reuses, because
 * Egyptian addresses are written as often as "٣ ش مصدق" as with the full street name.
 */
export function matchAddressToArea(address: string, streets: StreetEntry[]): AddressMatch {
	const addrTokens = new Set(tokens(address));
	if (addrTokens.size === 0) return { matched: false, strength: null, hit: null, unknown: [] };

	for (const entry of streets) {
		const words = tokens(entry.name);
		// A lone common word (an entry that is just البحر) is not a full match: every
		// city has one, so it cannot bind the address to this area over another.
		const distinctive =
			words.length >= 2 || words.some((w) => !COMMON.has(w) && w !== 'شارع' && w !== 'ميدان');
		if (words.length > 0 && distinctive && words.every((w) => addrTokens.has(w))) {
			return { matched: true, strength: 'full', hit: entry.name, unknown: [] };
		}
	}

	for (const entry of streets) {
		const words = tokens(entry.name).filter(
			(t) => t.length >= 4 && !COMMON.has(t) && !/^\d+$/.test(t) && t !== 'شارع' && t !== 'ميدان'
		);
		if (words.some((w) => addrTokens.has(w))) {
			return { matched: true, strength: 'word', hit: entry.name, unknown: [] };
		}
	}

	const known = new Set<string>();
	for (const entry of streets) for (const w of tokens(entry.name)) known.add(w);
	const unknown = [...addrTokens].filter(
		(t) => !known.has(t) && t.length >= 3 && !/^\d+$/.test(t) && t !== 'شارع' && t !== 'ميدان'
	);
	return { matched: false, strength: null, hit: null, unknown: unknown.slice(0, 6) };
}

/**
 * Does the address name this district outright (e.g. "مدينة نصر", "الدقي")? Generic words
 * stay in here: "مدينة" is what separates مدينة نصر from any city's شارع النصر.
 */
export function mentionsPlace(address: string, placeName: string): boolean {
	const raw = (input: string) =>
		normalizeArabic(input)
			.split(' ')
			.filter((t) => t.length > 0)
			.map(canonical);
	const addrTokens = new Set(raw(address));
	const words = raw(placeName);
	return words.length > 0 && words.every((w) => addrTokens.has(w));
}
