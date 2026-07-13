import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { getVisitCount, recordVisit } from "../../../utils/visits";

const COOKIE_TTL_SECONDS = 60 * 60 * 12; // 12 hours -- one visit per slug per browser per half-day

interface CfLike {
	country?: string;
	latitude?: string | number;
	longitude?: string | number;
}

export const POST: APIRoute = async ({ params, request, cookies }) => {
	const slug = params.slug;
	if (!slug || typeof slug !== "string") return json({ error: "invalid_slug" }, 400);

	const cookieName = `visited_${slug}`;
	if (cookies.get(cookieName)?.value === "1") {
		const count = await getVisitCount(env.DB, slug);
		return json({ count, deduped: true });
	}

	const cf = (request as unknown as { cf?: CfLike }).cf;
	const lat = coerceCoord(cf?.latitude);
	const lon = coerceCoord(cf?.longitude);
	const country =
		typeof cf?.country === "string" && cf.country.length === 2 ? cf.country : null;

	const count = await recordVisit(env.DB, slug, { country, lat, lon });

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
	const slug = params.slug;
	if (!slug || typeof slug !== "string") return json({ error: "invalid_slug" }, 400);
	const count = await getVisitCount(env.DB, slug);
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
