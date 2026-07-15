import { defineMiddleware } from "astro:middleware";
import { after } from "emdash";
import { env } from "cloudflare:workers";
import { broadcastNewStory } from "./utils/newsletter";

/**
 * Publish detector.
 *
 * EmDash's publish route is POST /_emdash/api/content/{collection}/{id}/publish.
 * We let it run untouched, then if the response is a success we fire the
 * subscriber broadcast via `after()` so the response returns immediately
 * and Cloudflare's `waitUntil` carries the outbound Resend calls after the
 * publish response is already on its way back to the admin UI.
 *
 * Broadcast is idempotent (newsletter_broadcasts table dedupes by post_id),
 * so re-publishes of the same post never spam subscribers a second time.
 */

const PUBLISH_ROUTE_RE = /^\/_emdash\/api\/content\/posts\/([^/]+)\/publish\/?$/;

interface ResendEnv {
	RESEND_API_KEY?: string;
	NEWSLETTER_FROM_EMAIL?: string;
	NEWSLETTER_FROM_NAME?: string;
}

export const onRequest = defineMiddleware(async (context, next) => {
	const response = await next();

	if (context.request.method !== "POST") return response;
	if (!response.ok) return response;

	const match = PUBLISH_ROUTE_RE.exec(context.url.pathname);
	if (!match) return response;
	const postId = match[1];
	if (!postId) return response;

	const siteOrigin = context.url.origin;
	after(async () => {
		try {
			const result = await broadcastNewStory(
				env.DB,
				env as unknown as ResendEnv,
				siteOrigin,
				postId,
			);
			console.log(
				`[newsletter] broadcast post ${postId}: status=${result.status}, subscribers=${result.subscriberCount}, sent=${result.sent}, failed=${result.failed}`,
			);
		} catch (err) {
			console.error("[newsletter] broadcast threw for post", postId, err);
		}
	});

	return response;
});
