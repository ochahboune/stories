/**
 * Formats a date as an Arabic relative-time string like the kabbos.com
 * archive ("منذ يومين", "منذ أسبوعين", "منذ 3 أشهر").
 *
 * Uses Intl.RelativeTimeFormat with locale "ar" and the "long" style,
 * bucketing into the largest unit that fits (year > month > week > day >
 * hour > minute). We always report in the past ("منذ ...") so callers
 * pass a publish date.
 */
const RTF = new Intl.RelativeTimeFormat("ar", {
	numeric: "auto",
	style: "long",
});

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const MONTH = 30 * DAY;
const YEAR = 365 * DAY;

export function arabicRelativeDate(
	date: Date | null | undefined,
	now: Date = new Date(),
): string | null {
	if (!date) return null;
	const diff = date.getTime() - now.getTime();
	const abs = Math.abs(diff);
	const sign = diff <= 0 ? -1 : 1;

	if (abs < HOUR) {
		return RTF.format(sign * Math.max(1, Math.round(abs / MINUTE)), "minute");
	}
	if (abs < DAY) {
		return RTF.format(sign * Math.round(abs / HOUR), "hour");
	}
	if (abs < WEEK) {
		return RTF.format(sign * Math.round(abs / DAY), "day");
	}
	if (abs < MONTH) {
		return RTF.format(sign * Math.round(abs / WEEK), "week");
	}
	if (abs < YEAR) {
		return RTF.format(sign * Math.round(abs / MONTH), "month");
	}
	return RTF.format(sign * Math.round(abs / YEAR), "year");
}

/**
 * Formats an absolute Arabic date (e.g. "10 يوليو 2026") using the
 * Islamic-friendly Latin-number Arabic locale. Used for byline/meta rows
 * where relative time isn't appropriate (e.g. structured data).
 */
export function arabicAbsoluteDate(date: Date | null | undefined): string | null {
	if (!date) return null;
	return new Intl.DateTimeFormat("ar", {
		year: "numeric",
		month: "long",
		day: "numeric",
	}).format(date);
}
