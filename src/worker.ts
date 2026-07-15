// Worker entry: Astro's fetch handler plus EmDash's scheduled() handler, which
// the Cron Trigger in wrangler.jsonc drives. PluginBridge is the sandbox
// Durable Object, re-exported here so its binding resolves.
//
// We wrap emdash's default worker so we can insert our own newsletter-pending
// check into the cron path -- runs every minute as a safety net so any post
// that reached "published" state but whose Astro middleware didn't fire (e.g.
// an admin-UI update via a URL our middleware pattern doesn't cover) still
// gets its subscriber broadcast within 60 seconds.

import emdashWorker from "@emdash-cms/cloudflare/worker";
import { findAndBroadcastPending } from "./utils/newsletter";
import { ensureAllPostSlugs } from "./utils/slug";

export { PluginBridge } from "@emdash-cms/cloudflare/worker";

interface WorkerEnv {
	DB: D1Database;
	SITE_ORIGIN?: string;
	RESEND_API_KEY?: string;
	NEWSLETTER_FROM_EMAIL?: string;
	NEWSLETTER_FROM_NAME?: string;
}

const DEFAULT_SITE_ORIGIN = "https://stories.chahbouneothman.workers.dev";

export default {
	fetch: emdashWorker.fetch,
	scheduled: async (
		event: ScheduledController,
		env: WorkerEnv,
		ctx: ExecutionContext,
	) => {
		const siteOrigin = env.SITE_ORIGIN || DEFAULT_SITE_ORIGIN;
		ctx.waitUntil(
			(async () => {
				try {
					const slugs = await ensureAllPostSlugs(env.DB);
					for (const s of slugs) {
						console.log(
							`[slug cron] auto-set ${s.id}: "${s.title}" → "${s.slug}"`,
						);
					}
					const results = await findAndBroadcastPending(env.DB, env, siteOrigin);
					for (const r of results) {
						console.log(
							`[newsletter cron] broadcast ${r.postId}: status=${r.status}, sent=${r.sent}, failed=${r.failed}`,
						);
					}
				} catch (err) {
					console.error("[newsletter cron] post-process failed:", err);
				}
			})(),
		);
		if (emdashWorker.scheduled) {
			await emdashWorker.scheduled(event, env, ctx);
		}
	},
};
