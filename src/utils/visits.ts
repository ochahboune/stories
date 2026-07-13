/**
 * Visit tracking storage.
 *
 * Keyed by the immutable post ID (ec_posts.id, a ULID) rather than the URL
 * slug, so renaming a post's slug in the admin does not orphan the counter.
 * The API endpoint resolves URL slug → post_id via ec_posts before writing.
 *
 * Two tables kept intentionally simple:
 *   - visit_counts(post_id, count, updated_at) — per-story cumulative counter
 *   - visit_pings(id, post_id, country, lat, lon, ts)
 *     — bounded log of recent visits, used only to render the globe widget.
 *       We prune to MAX_PINGS on every insert so the table never grows.
 *
 * Bootstrapped lazily via CREATE TABLE IF NOT EXISTS the first time an API
 * route touches the DB, memoized per worker instance.
 */

export const MAX_PINGS = 500;

let bootstrapped = false;

export async function ensureVisitsSchema(db: D1Database): Promise<void> {
	if (bootstrapped) return;
	await db.batch([
		db.prepare(
			`CREATE TABLE IF NOT EXISTS visit_counts (
				post_id TEXT PRIMARY KEY,
				count INTEGER NOT NULL DEFAULT 0,
				updated_at INTEGER NOT NULL DEFAULT 0
			)`,
		),
		db.prepare(
			`CREATE TABLE IF NOT EXISTS visit_pings (
				id INTEGER PRIMARY KEY AUTOINCREMENT,
				post_id TEXT NOT NULL,
				country TEXT,
				lat REAL,
				lon REAL,
				ts INTEGER NOT NULL
			)`,
		),
		db.prepare(`CREATE INDEX IF NOT EXISTS idx_visit_pings_ts ON visit_pings(ts DESC)`),
	]);
	bootstrapped = true;
}

/**
 * Resolve the URL slug (which may be either the canonical slug or the raw
 * ULID, since EmDash routes both) to the post's immutable ec_posts.id.
 * Returns null if no matching post exists.
 */
export async function resolvePostIdFromUrlSlug(
	db: D1Database,
	urlSlug: string,
): Promise<string | null> {
	const row = await db
		.prepare(`SELECT id FROM ec_posts WHERE slug = ? OR id = ? LIMIT 1`)
		.bind(urlSlug, urlSlug)
		.first<{ id: string }>();
	return row?.id ?? null;
}

export async function recordVisit(
	db: D1Database,
	postId: string,
	source: { country?: string | null; lat?: number | null; lon?: number | null },
): Promise<number> {
	await ensureVisitsSchema(db);
	const now = Date.now();
	const roundedLat = source.lat != null ? Math.round(source.lat * 10) / 10 : null;
	const roundedLon = source.lon != null ? Math.round(source.lon * 10) / 10 : null;

	await db.batch([
		db
			.prepare(
				`INSERT INTO visit_counts (post_id, count, updated_at) VALUES (?, 1, ?)
				 ON CONFLICT(post_id) DO UPDATE SET
					count = count + 1,
					updated_at = excluded.updated_at`,
			)
			.bind(postId, now),
		db
			.prepare(`INSERT INTO visit_pings (post_id, country, lat, lon, ts) VALUES (?, ?, ?, ?, ?)`)
			.bind(postId, source.country ?? null, roundedLat, roundedLon, now),
		db
			.prepare(
				`DELETE FROM visit_pings WHERE id IN (
					SELECT id FROM visit_pings ORDER BY ts DESC LIMIT -1 OFFSET ?
				)`,
			)
			.bind(MAX_PINGS),
	]);

	const row = await db
		.prepare(`SELECT count FROM visit_counts WHERE post_id = ?`)
		.bind(postId)
		.first<{ count: number }>();
	return row?.count ?? 0;
}

export async function getVisitCount(db: D1Database, postId: string): Promise<number> {
	await ensureVisitsSchema(db);
	const row = await db
		.prepare(`SELECT count FROM visit_counts WHERE post_id = ?`)
		.bind(postId)
		.first<{ count: number }>();
	return row?.count ?? 0;
}

export async function getVisitCountsForIds(
	db: D1Database,
	postIds: string[],
): Promise<Map<string, number>> {
	const map = new Map<string, number>();
	if (postIds.length === 0) return map;
	await ensureVisitsSchema(db);
	const placeholders = postIds.map(() => "?").join(",");
	const rows = await db
		.prepare(`SELECT post_id, count FROM visit_counts WHERE post_id IN (${placeholders})`)
		.bind(...postIds)
		.all<{ post_id: string; count: number }>();
	for (const row of rows.results ?? []) map.set(row.post_id, row.count);
	return map;
}

export interface VisitDot {
	lat: number;
	lon: number;
	country: string | null;
	ts: number;
}

export async function getRecentVisitDots(db: D1Database, limit = MAX_PINGS): Promise<VisitDot[]> {
	await ensureVisitsSchema(db);
	const rows = await db
		.prepare(
			`SELECT lat, lon, country, ts FROM visit_pings
			 WHERE lat IS NOT NULL AND lon IS NOT NULL
			 ORDER BY ts DESC LIMIT ?`,
		)
		.bind(limit)
		.all<{ lat: number; lon: number; country: string | null; ts: number }>();
	return rows.results ?? [];
}
