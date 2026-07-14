/** Resolved media reference from getSiteSettings() */
export interface MediaReference {
	mediaId: string;
	alt?: string;
	url?: string;
}

export interface BlogSiteIdentitySettings {
	title?: string;
	tagline?: string;
	logo?: MediaReference;
	favicon?: MediaReference;
}

const DEFAULT_SITE_TITLE = "أسفار العابرين";
const DEFAULT_SITE_TAGLINE =
	"قصص قصيرة وخواطر أدبية تُنشر حين تنضج، لا حين يحين موعد النشر.";

export function resolveBlogSiteIdentity(settings?: BlogSiteIdentitySettings) {
	return {
		siteTitle: nonEmpty(settings?.title) ?? DEFAULT_SITE_TITLE,
		siteTagline: nonEmpty(settings?.tagline) ?? DEFAULT_SITE_TAGLINE,
		siteLogo: settings?.logo?.url ? settings.logo : null,
	};
}

/**
 * Treat null, undefined, and blank strings identically. Site-settings
 * fields in D1 are often stored as `""` after being cleared in the admin
 * UI rather than as NULL, so a plain `??` fallback would let empty
 * strings through and starve the `<meta name="description">` tag.
 */
function nonEmpty(value: string | null | undefined): string | undefined {
	if (value == null) return undefined;
	const trimmed = value.trim();
	return trimmed.length > 0 ? trimmed : undefined;
}
