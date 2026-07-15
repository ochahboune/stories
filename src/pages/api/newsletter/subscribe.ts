import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { sendWelcomeEmail, subscribe } from "../../../utils/newsletter";

interface CfLike {
	country?: string;
}

interface ResendEnv {
	RESEND_API_KEY?: string;
	NEWSLETTER_FROM_EMAIL?: string;
	NEWSLETTER_FROM_NAME?: string;
}

export const POST: APIRoute = async ({ request, url }) => {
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

	// Fire welcome email on new subscriptions only. Failures are logged
	// but do not fail the request -- storage is the source of truth,
	// email is best-effort.
	if (result.status === "created") {
		const siteOrigin = url.origin;
		const emailResult = await sendWelcomeEmail(env as unknown as ResendEnv, {
			toEmail: result.email,
			unsubscribeToken: result.unsubscribeToken,
			siteOrigin,
		});
		return json({
			status: result.status,
			email: result.email,
			emailSent: emailResult.sent,
			// Only surface non-sensitive failure info to the client:
			emailSkipped: emailResult.skipped,
		});
	}

	return json({ status: result.status, email: result.email });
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
