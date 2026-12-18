/** Baghdad display clock. Storage is always UTC epoch milliseconds; display is UTC+3 (Iraq has no DST). */

export const BAGHDAD_OFFSET_MS = 3 * 60 * 60 * 1000;
export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

export const AR_MONTHS = [
	'كانون الثاني',
	'شباط',
	'آذار',
	'نيسان',
	'أيار',
	'حزيران',
	'تموز',
	'آب',
	'أيلول',
	'تشرين الأول',
	'تشرين الثاني',
	'كانون الأول'
];

export const AR_WEEKDAYS = [
	'الأحد',
	'الاثنين',
	'الثلاثاء',
	'الأربعاء',
	'الخميس',
	'الجمعة',
	'السبت'
];

export type BaghdadParts = {
	year: number;
	month: number;
	day: number;
	weekday: number;
	hour: number;
	minute: number;
	second: number;
};

/** Wall-clock parts in Baghdad for a UTC epoch value (month is 0-based). */
export function baghdadParts(ms: number): BaghdadParts {
	const d = new Date(ms + BAGHDAD_OFFSET_MS);
	return {
		year: d.getUTCFullYear(),
		month: d.getUTCMonth(),
		day: d.getUTCDate(),
		weekday: d.getUTCDay(),
		hour: d.getUTCHours(),
		minute: d.getUTCMinutes(),
		second: d.getUTCSeconds()
	};
}

/** Epoch ms for a Baghdad wall-clock timestamp. */
export function fromBaghdad(
	year: number,
	month: number,
	day: number,
	hour = 0,
	minute = 0,
	second = 0,
	ms = 0
): number {
	return Date.UTC(year, month, day, hour, minute, second, ms) - BAGHDAD_OFFSET_MS;
}

export function startOfBaghdadDay(ms: number): number {
	const p = baghdadParts(ms);
	return fromBaghdad(p.year, p.month, p.day);
}

export function endOfBaghdadDay(ms: number): number {
	return startOfBaghdadDay(ms) + DAY_MS - 1;
}

export function addBaghdadDays(ms: number, days: number): number {
	const p = baghdadParts(ms);
	return fromBaghdad(p.year, p.month, p.day + days);
}

/** Week starts on Saturday (Iraqi work week: Saturday–Thursday; Friday is the weekend). */
export function startOfBaghdadWeek(ms: number): number {
	const p = baghdadParts(ms);
	const daysSinceSaturday = (p.weekday + 1) % 7;
	return fromBaghdad(p.year, p.month, p.day - daysSinceSaturday);
}

export function startOfBaghdadMonth(ms: number): number {
	const p = baghdadParts(ms);
	return fromBaghdad(p.year, p.month, 1);
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** 24-hour clock, e.g. `14:44`. */
export function formatTime(ms: number): string {
	const p = baghdadParts(ms);
	return `${pad2(p.hour)}:${pad2(p.minute)}`;
}

/** Short numeric date, e.g. `15/12`. */
export function formatDayMonth(ms: number): string {
	const p = baghdadParts(ms);
	return `${pad2(p.day)}/${pad2(p.month + 1)}`;
}

/** Date + time, e.g. `15/12 14:44`. */
export function formatDateTime(ms: number): string {
	return `${formatDayMonth(ms)} ${formatTime(ms)}`;
}

/** Arabic long date, e.g. `الثلاثاء 15 كانون الأول`. */
export function formatLongDateAr(ms: number): string {
	const p = baghdadParts(ms);
	return `${AR_WEEKDAYS[p.weekday]} ${p.day} ${AR_MONTHS[p.month]}`;
}

/** Local ISO-like date key in Baghdad, e.g. `2026-12-15`. */
export function baghdadDateKey(ms: number): string {
	const p = baghdadParts(ms);
	return `${p.year}-${pad2(p.month + 1)}-${pad2(p.day)}`;
}

/** Relative age in short Arabic, e.g. `منذ 6 د`, `منذ ساعتين`, `الآن`. */
export function relativeAge(ms: number, now: number = Date.now()): string {
	const diff = Math.max(0, now - ms);
	const minutes = Math.floor(diff / MINUTE_MS);
	if (minutes < 1) return 'الآن';
	if (minutes < 60) return `منذ ${minutes} د`;
	const hours = Math.floor(minutes / 60);
	if (hours === 1) return 'منذ ساعة';
	if (hours === 2) return 'منذ ساعتين';
	if (hours < 24) return `منذ ${hours} ساعات`;
	const days = Math.floor(hours / 24);
	if (days === 1) return 'منذ يوم';
	if (days === 2) return 'منذ يومين';
	if (days < 11) return `منذ ${days} أيام`;
	return `منذ ${days} يوماً`;
}

/** Duration in Arabic hours, e.g. `9.4 ساعة`. */
export function formatHoursAr(hours: number): string {
	const rounded = Math.round(hours * 10) / 10;
	return `${rounded} ساعة`;
}

/** Format integer with thousands separators using Western digits. */
export function formatNumber(n: number): string {
	return new Intl.NumberFormat('en-US').format(Math.round(n));
}

/** Currency amount with thousands separators, e.g. `892,000 ج.م`. */
export function formatMoney(n: number, currency: string = 'ج.م'): string {
	return `${formatNumber(n)} ${currency}`;
}

/** Time-of-day label for a pickup window, e.g. `اليوم، 16:00 · 18:00`. */
export function formatWindow(startMs: number, endMs: number, now: number = Date.now()): string {
	const startDay = startOfBaghdadDay(startMs);
	const today = startOfBaghdadDay(now);
	const tomorrow = today + DAY_MS;
	let dayLabel = formatDayMonth(startMs);
	if (startDay === today) dayLabel = 'اليوم';
	else if (startDay === tomorrow) dayLabel = 'غداً';
	return `${dayLabel}، ${formatTime(startMs)} · ${formatTime(endMs)}`;
}
