import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { getVisitCount, recordVisit, resolvePostIdFromUrlSlug } from "../../../utils/visits";

const COOKIE_TTL_SECONDS = 60 * 60 * 12; // 12 hours -- one visit per post per browser per half-day

interface CfLike {
	country?: string;
	latitude?: string | number;
	longitude?: string | number;
}

export const POST: APIRoute = async ({ params, request, cookies }) => {
	const urlSlug = params.slug;
	if (!urlSlug || typeof urlSlug !== "string") return json({ error: "invalid_slug" }, 400);

	const postId = await resolvePostIdFromUrlSlug(env.DB, urlSlug);
	if (!postId) return json({ error: "post_not_found" }, 404);

	// Cookie is keyed by immutable post_id so that a slug rename doesn't
	// let a returning visitor re-inflate the counter.
	const cookieName = `visited_${postId}`;
	if (cookies.get(cookieName)?.value === "1") {
		const count = await getVisitCount(env.DB, postId);
		return json({ count, deduped: true });
	}

	const cf = (request as unknown as { cf?: CfLike }).cf;
	const lat = coerceCoord(cf?.latitude);
	const lon = coerceCoord(cf?.longitude);
	const country =
		typeof cf?.country === "string" && cf.country.length === 2 ? cf.country : null;

	const count = await recordVisit(env.DB, postId, { country, lat, lon });

	cookies.set(cookieName, "1", {
		path: "/",
		maxAge: COOKIE_TTL_SECONDS,
		httpOnly: true,
		sameSite: "lax",
		secure: request.url.startsWith("https://"),
	});

	return json({ count, deduped: false });
};

export const GET: APIRoute = async ({ params }) => {
	const urlSlug = params.slug;
	if (!urlSlug || typeof urlSlug !== "string") return json({ error: "invalid_slug" }, 400);
	const postId = await resolvePostIdFromUrlSlug(env.DB, urlSlug);
	if (!postId) return json({ count: 0 });
	const count = await getVisitCount(env.DB, postId);
	return json({ count });
};

function coerceCoord(value: string | number | undefined): number | null {
	if (value == null) return null;
	const n = typeof value === "number" ? value : Number.parseFloat(value);
	return Number.isFinite(n) ? n : null;
}

function json(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: {
			"Content-Type": "application/json; charset=utf-8",
			"Cache-Control": "no-store",
		},
	});
}
