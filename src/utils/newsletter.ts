/**
 * Newsletter subscriber storage + email delivery.
 *
 * Storage: single table `newsletter_subscribers` keyed by email, auto-created
 * on first API touch. Each row carries an unsubscribe_token so unsubscribe
 * links in outgoing emails don't need auth or a login.
 *
 * Email: sendWelcomeEmail() posts to Resend when RESEND_API_KEY is set. When
 * the key is missing (mid-setup, dev, etc.) it logs a warning and returns
 * success so subscribe() still resolves cleanly and the subscriber is still
 * saved.
 */

let bootstrapped = false;

export async function ensureNewsletterSchema(db: D1Database): Promise<void> {
	if (bootstrapped) return;
	await db
		.prepare(
			`CREATE TABLE IF NOT EXISTS newsletter_subscribers (
				email TEXT PRIMARY KEY,
				subscribed_at INTEGER NOT NULL,
				confirmed INTEGER NOT NULL DEFAULT 1,
				country TEXT,
				unsubscribe_token TEXT NOT NULL DEFAULT ''
			)`,
		)
		.run();
	bootstrapped = true;
}

export type SubscribeResult =
	| { status: "created"; email: string; unsubscribeToken: string }
	| { status: "already_subscribed"; email: string; unsubscribeToken: string }
	| { status: "invalid_email" };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(input: unknown): string | null {
	if (typeof input !== "string") return null;
	const trimmed = input.trim().toLowerCase();
	if (!EMAIL_RE.test(trimmed)) return null;
	if (trimmed.length > 254) return null;
	return trimmed;
}

/** 128-bit random token, hex-encoded (32 chars). Safe to embed in URL. */
function generateUnsubscribeToken(): string {
	const bytes = new Uint8Array(16);
	crypto.getRandomValues(bytes);
	return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function subscribe(
	db: D1Database,
	email: string,
	country: string | null,
): Promise<SubscribeResult> {
	const normalized = normalizeEmail(email);
	if (!normalized) return { status: "invalid_email" };
	await ensureNewsletterSchema(db);

	const now = Date.now();
	const token = generateUnsubscribeToken();
	const result = await db
		.prepare(
			`INSERT INTO newsletter_subscribers (email, subscribed_at, country, unsubscribe_token)
			 VALUES (?, ?, ?, ?)
			 ON CONFLICT(email) DO NOTHING`,
		)
		.bind(normalized, now, country, token)
		.run();

	if (result.meta.changes === 0) {
		// Already existed -- fetch the existing token so we can still surface
		// an unsubscribe link if the caller wants to re-send the welcome.
		const row = await db
			.prepare(`SELECT unsubscribe_token FROM newsletter_subscribers WHERE email = ?`)
			.bind(normalized)
			.first<{ unsubscribe_token: string }>();
		return {
			status: "already_subscribed",
			email: normalized,
			unsubscribeToken: row?.unsubscribe_token ?? "",
		};
	}
	return { status: "created", email: normalized, unsubscribeToken: token };
}

export async function unsubscribeByToken(
	db: D1Database,
	token: string,
): Promise<{ status: "removed" | "not_found"; email?: string }> {
	if (!token || typeof token !== "string" || token.length !== 32) {
		return { status: "not_found" };
	}
	await ensureNewsletterSchema(db);
	const row = await db
		.prepare(`SELECT email FROM newsletter_subscribers WHERE unsubscribe_token = ?`)
		.bind(token)
		.first<{ email: string }>();
	if (!row) return { status: "not_found" };
	await db
		.prepare(`DELETE FROM newsletter_subscribers WHERE unsubscribe_token = ?`)
		.bind(token)
		.run();
	return { status: "removed", email: row.email };
}

// ---------------------------------------------------------------------------
// Email delivery via Resend
// ---------------------------------------------------------------------------

interface WelcomeEmailInput {
	toEmail: string;
	unsubscribeToken: string;
	siteOrigin: string;
	fromEmail?: string;
	fromName?: string;
}

interface ResendEnv {
	RESEND_API_KEY?: string;
	NEWSLETTER_FROM_EMAIL?: string;
	NEWSLETTER_FROM_NAME?: string;
}

const DEFAULT_FROM_EMAIL = "hello@othman-stories.com";
const DEFAULT_FROM_NAME = "أسفار العابرين";

export async function sendWelcomeEmail(
	env: ResendEnv,
	input: WelcomeEmailInput,
): Promise<{ sent: boolean; skipped?: string; error?: string }> {
	const apiKey = env.RESEND_API_KEY;
	if (!apiKey) {
		console.warn(
			"[newsletter] RESEND_API_KEY not set — skipping welcome email for",
			input.toEmail,
		);
		return { sent: false, skipped: "no_api_key" };
	}

	const fromEmail = input.fromEmail || env.NEWSLETTER_FROM_EMAIL || DEFAULT_FROM_EMAIL;
	const fromName = input.fromName || env.NEWSLETTER_FROM_NAME || DEFAULT_FROM_NAME;

	const unsubscribeUrl = `${input.siteOrigin}/api/newsletter/unsubscribe?token=${input.unsubscribeToken}`;
	const html = renderWelcomeHtml({ siteOrigin: input.siteOrigin, unsubscribeUrl });
	const text = renderWelcomeText({ siteOrigin: input.siteOrigin, unsubscribeUrl });

	try {
		const res = await fetch("https://api.resend.com/emails", {
			method: "POST",
			headers: {
				Authorization: `Bearer ${apiKey}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				from: `${fromName} <${fromEmail}>`,
				to: [input.toEmail],
				subject: "مرحباً بك في نشرة أسفار العابرين",
				html,
				text,
				// RFC 8058 one-click unsubscribe -- lets Gmail / Apple Mail
				// expose a native "unsubscribe" button in the message header.
				headers: {
					"List-Unsubscribe": `<${unsubscribeUrl}>`,
					"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
				},
			}),
		});
		if (!res.ok) {
			const errText = await res.text().catch(() => "");
			console.error("[newsletter] Resend failed:", res.status, errText);
			return { sent: false, error: `resend_${res.status}` };
		}
		return { sent: true };
	} catch (err) {
		console.error("[newsletter] Resend threw:", err);
		return { sent: false, error: "network" };
	}
}

function renderWelcomeHtml(input: { siteOrigin: string; unsubscribeUrl: string }): string {
	return `<!doctype html>
<html lang="ar" dir="rtl">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#0d0d0d;font-family:'IBM Plex Sans Arabic',Tahoma,Arial,sans-serif;color:#e5e5e5;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0d0d0d;">
<tr><td align="center" style="padding:40px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#141414;border:1px solid #262626;border-radius:12px;">
<tr><td style="padding:32px 28px;text-align:right;">
<h1 style="margin:0 0 12px;font-size:24px;font-weight:700;color:#fafafa;">أهلاً بك في نشرة أسفار العابرين</h1>
<p style="margin:0 0 16px;font-size:15px;line-height:1.7;color:#d4d4d4;">
شكراً لاشتراكك. سيصلك بريدٌ خفيف عند صدور كل قصة جديدة، لا نشرات دورية ولا محتوى ترويجي.
</p>
<p style="margin:0 0 24px;font-size:15px;line-height:1.7;color:#d4d4d4;">
حتى ذلك الحين، يمكنك تصفّح ما نُشر مسبقاً من موقعنا.
</p>
<p style="margin:0 0 32px;">
<a href="${input.siteOrigin}" style="display:inline-block;padding:12px 24px;background:#0066cc;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:700;font-size:14px;">
تصفّح القصص
</a>
</p>
<p style="margin:0;padding-top:24px;border-top:1px solid #262626;font-size:12px;color:#8a8a8a;line-height:1.7;">
تلقّيت هذه الرسالة لأنك سجّلت بريدك في <a href="${input.siteOrigin}" style="color:#8a8a8a;">أسفار العابرين</a>.
لإلغاء الاشتراك في أي وقت، <a href="${input.unsubscribeUrl}" style="color:#8a8a8a;">اضغط هنا</a>.
</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

function renderWelcomeText(input: { siteOrigin: string; unsubscribeUrl: string }): string {
	return `أهلاً بك في نشرة أسفار العابرين

شكراً لاشتراكك. سيصلك بريدٌ خفيف عند صدور كل قصة جديدة، لا نشرات دورية ولا محتوى ترويجي.

تصفّح القصص: ${input.siteOrigin}

--
لإلغاء الاشتراك: ${input.unsubscribeUrl}
`;
}
