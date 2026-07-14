/**
 * Newsletter subscriber storage.
 *
 * Single table `newsletter_subscribers` keyed by email, auto-created on
 * first API touch. `confirmed` is present for a future double-opt-in flow
 * but stored subscriptions are considered active on insert for now.
 */

let bootstrapped = false;

export async function ensureNewsletterSchema(db: D1Database): Promise<void> {
	if (bootstrapped) return;
	await db
		.prepare(
			`CREATE TABLE IF NOT EXISTS newsletter_subscribers (
				email TEXT PRIMARY KEY,
				subscribed_at INTEGER NOT NULL,
				confirmed INTEGER NOT NULL DEFAULT 1,
				country TEXT
			)`,
		)
		.run();
	bootstrapped = true;
}

export type SubscribeResult =
	| { status: "created"; email: string }
	| { status: "already_subscribed"; email: string }
	| { status: "invalid_email" };

// RFC 5322 in the strictest sense is huge; this covers everything a normal
// user would type without letting through obvious garbage.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(input: unknown): string | null {
	if (typeof input !== "string") return null;
	const trimmed = input.trim().toLowerCase();
	if (!EMAIL_RE.test(trimmed)) return null;
	if (trimmed.length > 254) return null; // per RFC hard limit
	return trimmed;
}

export async function subscribe(
	db: D1Database,
	email: string,
	country: string | null,
): Promise<SubscribeResult> {
	const normalized = normalizeEmail(email);
	if (!normalized) return { status: "invalid_email" };
	await ensureNewsletterSchema(db);

	const now = Date.now();
	const result = await db
		.prepare(
			`INSERT INTO newsletter_subscribers (email, subscribed_at, country)
			 VALUES (?, ?, ?)
			 ON CONFLICT(email) DO NOTHING`,
		)
		.bind(normalized, now, country)
		.run();

	if (result.meta.changes === 0) {
		return { status: "already_subscribed", email: normalized };
	}
	return { status: "created", email: normalized };
}
