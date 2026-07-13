import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { getRecentVisitDots } from "../../../utils/visits";

export const GET: APIRoute = async ({ url }) => {
	const limitParam = url.searchParams.get("limit");
	const parsed = limitParam ? Number.parseInt(limitParam, 10) : 200;
	const limit = Number.isFinite(parsed) ? Math.max(1, Math.min(500, parsed)) : 200;

	const dots = await getRecentVisitDots(env.DB, limit);

	return new Response(JSON.stringify({ dots }), {
		status: 200,
		headers: {
			"Content-Type": "application/json; charset=utf-8",
			"Cache-Control": "public, max-age=60",
		},
	});
};
