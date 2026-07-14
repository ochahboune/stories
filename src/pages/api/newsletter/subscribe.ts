import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { subscribe } from "../../../utils/newsletter";

interface CfLike {
	country?: string;
}

export const POST: APIRoute = async ({ request }) => {
	let email: unknown;

	const contentType = request.headers.get("content-type") ?? "";
	if (contentType.includes("application/json")) {
		try {
			const body = (await request.json()) as { email?: unknown };
			email = body.email;
		} catch {
			return json({ error: "invalid_body" }, 400);
		}
	} else {
		const form = await request.formData();
		email = form.get("email");
	}

	const cf = (request as unknown as { cf?: CfLike }).cf;
	const country =
		typeof cf?.country === "string" && cf.country.length === 2 ? cf.country : null;

	const result = await subscribe(env.DB, typeof email === "string" ? email : "", country);

	if (result.status === "invalid_email") {
		return json({ status: "invalid_email" }, 400);
	}
	return json(result);
};

function json(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: {
			"Content-Type": "application/json; charset=utf-8",
			"Cache-Control": "no-store",
		},
	});
}
