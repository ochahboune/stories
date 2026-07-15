import { defineMiddleware } from "astro:middleware";
import { after } from "emdash";
import { env } from "cloudflare:workers";
import { findAndBroadcastPending } from "./utils/newsletter";
import { ensureAllPostSlugs } from "./utils/slug";

/**
 * Publish detector.
 *
 * The admin UI can reach "published" state through at least three URLs:
 *   POST   /_emdash/api/content/posts             (create-as-published)
 *   POST   /_emdash/api/content/posts/{id}/publish (dedicated publish)
 *   PATCH  /_emdash/api/content/posts/{id}         (update status→published)
 *
 * Rather than trying to enumerate every path + payload shape, we treat any
 * successful write to the posts collection as "something may have just
 * become newly-published" and delegate to findAndBroadcastPending, which
 * queries D1 for posts NOT yet in newsletter_broadcasts and handles the
 * fanout. Idempotent, so extra invocations are cheap.
 *
 * The broadcast runs via emdash's after() → Cloudflare waitUntil, so the
 * admin UI's publish response returns immediately.
 */

const POSTS_WRITE_RE = /^\/_emdash\/api\/content\/posts(?:\/.*)?\/?$/;
const WRITE_METHODS = new Set(["POST", "PATCH", "PUT"]);

interface ResendEnv {
	RESEND_API_KEY?: string;
	NEWSLETTER_FROM_EMAIL?: string;
	NEWSLETTER_FROM_NAME?: string;
}

export const onRequest = defineMiddleware(async (context, next) => {
	const response = await next();

	if (!WRITE_METHODS.has(context.request.method)) return response;
	if (!response.ok) return response;
	if (!POSTS_WRITE_RE.test(context.url.pathname)) return response;

	const siteOrigin = context.url.origin;
	after(async () => {
		try {
			// Backfill Latin slugs first so any downstream broadcast email
			// links to /posts/{latin-slug} instead of /posts/{ULID}.
			const slugs = await ensureAllPostSlugs(env.DB);
			for (const s of slugs) {
				console.log(`[slug] auto-set ${s.id}: "${s.title}" → "${s.slug}"`);
			}
			const results = await findAndBroadcastPending(
				env.DB,
				env as unknown as ResendEnv,
				siteOrigin,
			);
			for (const r of results) {
				console.log(
					`[newsletter] broadcast ${r.postId}: status=${r.status}, sent=${r.sent}, failed=${r.failed}`,
				);
			}
		} catch (err) {
			console.error("[newsletter] middleware post-process failed:", err);
		}
	});

	return response;
});
