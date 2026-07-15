/**
 * Arabic-to-Latin slug generator.
 *
 * Mechanical transliteration -- Arabic script omits short vowels, so any
 * fully automatic slug will differ from what a human would write by hand
 * (e.g. غريب → "ghryb" not "ghareeb"). The output is always URL-safe and
 * unique per post; if the author wants a prettier slug they can override
 * in the admin UI and this generator will leave it alone (backfill only
 * touches rows where slug IS NULL).
 *
 * Design choices:
 * - Leading "ال" (the definite article) → "al-" for readability
 * - ع mapped to "a" (matches conventional English transliterations like
 *   "ain" for عين; the glottal stop has no clean ASCII equivalent)
 * - ة (taa marbuta) → "a" (final-form convention)
 * - Arabic-Indic digits → Western digits
 */

const HARAKAT_RE = /[ً-ْٰـ]/g;

const ARABIC_MAP: Record<string, string> = {
	// Alef forms
	ا: "a",
	أ: "a",
	إ: "i",
	آ: "a",
	ى: "a",
	// Hamza
	ء: "",
	ؤ: "u",
	ئ: "i",
	// Consonants
	ب: "b",
	ت: "t",
	ث: "th",
	ج: "j",
	ح: "h",
	خ: "kh",
	د: "d",
	ذ: "dh",
	ر: "r",
	ز: "z",
	س: "s",
	ش: "sh",
	ص: "s",
	ض: "d",
	ط: "t",
	ظ: "z",
	ع: "a",
	غ: "gh",
	ف: "f",
	ق: "q",
	ك: "k",
	ل: "l",
	م: "m",
	ن: "n",
	ه: "h",
	و: "w",
	ي: "y",
	// Taa marbuta (final form) → a
	ة: "a",
	// Arabic-Indic digits → Western
	"٠": "0",
	"١": "1",
	"٢": "2",
	"٣": "3",
	"٤": "4",
	"٥": "5",
	"٦": "6",
	"٧": "7",
	"٨": "8",
	"٩": "9",
};

/**
 * Convert an Arabic title to an ASCII slug. Non-Arabic characters that are
 * already Latin letters/digits are preserved as-is; other symbols become
 * hyphen separators.
 */
export function transliterate(text: string): string {
	// 1. Strip diacritics (fatha, kasra, damma, shadda, sukun, tatweel...)
	let out = text.replace(HARAKAT_RE, "");

	// 2. Definite article "ال" gets a trailing hyphen so "al-XXX" reads
	//    as two morphemes. Handle at string start and after whitespace.
	out = out.replace(/^ال/, "al-").replace(/(\s)ال/g, "$1al-");

	// 3. Map each character
	let mapped = "";
	for (const ch of out) {
		mapped += ARABIC_MAP[ch] ?? ch;
	}

	// 4. URL-safe: lowercase, collapse non-slug runs to a single hyphen,
	//    trim edge hyphens, cap length.
	return mapped
		.toLowerCase()
		.replace(/[^a-z0-9-]+/g, "-")
		.replace(/-+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 80);
}

/** Guarantee a non-empty slug; fallback to "post" if title contains no
 *  mappable characters. */
export function generateSlugFromTitle(title: string): string {
	return transliterate(title) || "post";
}

/**
 * Set a slug on a specific post if one isn't already set. Handles
 * uniqueness by appending -2, -3, ... on collision. Returns the slug
 * that was actually written, or null if no change was made (post already
 * has a slug, or 100 conflicts hit).
 */
export async function ensurePostSlug(
	db: D1Database,
	postId: string,
	title: string,
): Promise<string | null> {
	const base = generateSlugFromTitle(title);
	let slug = base;
	for (let attempt = 2; attempt < 100; attempt++) {
		const conflict = await db
			.prepare(`SELECT id FROM ec_posts WHERE slug = ? AND id != ?`)
			.bind(slug, postId)
			.first();
		if (!conflict) break;
		slug = `${base}-${attempt}`;
		if (attempt === 99) return null; // give up
	}

	const result = await db
		.prepare(`UPDATE ec_posts SET slug = ? WHERE id = ? AND slug IS NULL`)
		.bind(slug, postId)
		.run();
	return result.meta.changes > 0 ? slug : null;
}

/**
 * Backfill slugs for every published post that doesn't have one. Idempotent
 * — safe to call from both the on-write middleware and the every-minute
 * cron. Returns the list of posts that got a slug this pass.
 */
export async function ensureAllPostSlugs(
	db: D1Database,
): Promise<Array<{ id: string; title: string; slug: string }>> {
	const missing = await db
		.prepare(
			`SELECT id, title FROM ec_posts
			 WHERE slug IS NULL
			 AND status = 'published'
			 AND deleted_at IS NULL`,
		)
		.all<{ id: string; title: string }>();

	const set: Array<{ id: string; title: string; slug: string }> = [];
	for (const post of missing.results ?? []) {
		const slug = await ensurePostSlug(db, post.id, post.title);
		if (slug) set.push({ id: post.id, title: post.title, slug });
	}
	return set;
}
