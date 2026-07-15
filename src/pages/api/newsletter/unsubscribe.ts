import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { unsubscribeByToken } from "../../../utils/newsletter";

/**
 * Hit both from email clients (GET when the user clicks the link) and
 * from RFC 8058 one-click unsubscribe (POST). Same behavior for both:
 * verify the token, remove the row, render a small confirmation page.
 */

async function handle(token: string | null): Promise<Response> {
	if (!token) return htmlResponse(renderPage("error", "الرابط غير صالح."), 400);
	const result = await unsubscribeByToken(env.DB, token);
	if (result.status === "not_found") {
		return htmlResponse(renderPage("error", "لم نجد هذا الاشتراك. ربما أُلغي مسبقاً."), 404);
	}
	return htmlResponse(
		renderPage("ok", "تمّ إلغاء الاشتراك. لن يصلك بريدٌ منّا بعد الآن."),
		200,
	);
}

export const GET: APIRoute = async ({ url }) => handle(url.searchParams.get("token"));

export const POST: APIRoute = async ({ url, request }) => {
	// RFC 8058: token can arrive as query param or form body ("List-Unsubscribe=One-Click").
	let token = url.searchParams.get("token");
	if (!token) {
		try {
			const form = await request.formData();
			const raw = form.get("token");
			if (typeof raw === "string") token = raw;
		} catch {
			// no body -- fine
		}
	}
	return handle(token);
};

function htmlResponse(html: string, status: number): Response {
	return new Response(html, {
		status,
		headers: {
			"Content-Type": "text/html; charset=utf-8",
			"Cache-Control": "no-store",
		},
	});
}

function renderPage(state: "ok" | "error", message: string): string {
	const color = state === "ok" ? "#059669" : "#dc2626";
	return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
	<meta charset="utf-8">
	<meta name="viewport" content="width=device-width,initial-scale=1">
	<title>إلغاء الاشتراك — أسفار العابرين</title>
	<style>
		body { margin:0; font-family: 'IBM Plex Sans Arabic', Tahoma, Arial, sans-serif;
			background:#0d0d0d; color:#e5e5e5; display:flex; align-items:center;
			justify-content:center; min-height:100vh; padding:24px; }
		.card { max-width:480px; width:100%; background:#141414; border:1px solid #262626;
			border-radius:12px; padding:32px 28px; text-align:center; }
		h1 { margin:0 0 12px; font-size:22px; font-weight:700; color:#fafafa; }
		p.msg { margin:0 0 24px; font-size:15px; line-height:1.7; color:${color}; }
		a { display:inline-block; padding:12px 24px; background:#0066cc; color:#fff;
			text-decoration:none; border-radius:6px; font-weight:700; font-size:14px; }
	</style>
</head>
<body>
	<div class="card">
		<h1>إلغاء الاشتراك</h1>
		<p class="msg">${message}</p>
		<a href="/">العودة إلى الموقع</a>
	</div>
</body>
</html>`;
}
