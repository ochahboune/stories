import { extractPlainText } from "emdash";

const DESCRIPTION_MAX_LENGTH = 160;

/**
 * Derive a meta description for a post: prefer the explicit excerpt, then
 * fall back to plain text extracted from the first Portable Text blocks,
 * truncated at a word boundary near 160 chars.
 */
export function deriveDescription(
	excerpt: string | null | undefined,
	content: unknown,
	maxLength: number = DESCRIPTION_MAX_LENGTH,
): string | null {
	const trimmedExcerpt = typeof excerpt === "string" ? excerpt.trim() : "";
	if (trimmedExcerpt) return truncateAtWord(trimmedExcerpt, maxLength);

	if (!Array.isArray(content) || content.length === 0) return null;
	const plain = extractPlainText(content as never).trim();
	if (!plain) return null;
	return truncateAtWord(plain, maxLength);
}

function truncateAtWord(text: string, maxLength: number): string {
	if (text.length <= maxLength) return text;
	const slice = text.slice(0, maxLength + 1);
	const lastSpace = slice.lastIndexOf(" ");
	const cut = lastSpace > maxLength * 0.6 ? slice.slice(0, lastSpace) : slice.slice(0, maxLength);
	return `${cut.replace(/[\s.,،؛:!?-]+$/u, "")}…`;
}

interface ArticleJsonLdInput {
	url: string;
	title: string;
	description: string | null;
	image: string | null;
	publishedTime?: string | null;
	modifiedTime?: string | null;
	authorNames?: string[];
	siteName: string;
	siteUrl: string;
	inLanguage?: string;
	tags?: string[];
}

export function buildArticleJsonLd(input: ArticleJsonLdInput): Record<string, unknown> {
	const authors = (input.authorNames ?? []).filter(Boolean).map((name) => ({
		"@type": "Person",
		name,
	}));

	return {
		"@context": "https://schema.org",
		"@type": "Article",
		mainEntityOfPage: { "@type": "WebPage", "@id": input.url },
		headline: input.title,
		description: input.description ?? undefined,
		image: input.image ? [input.image] : undefined,
		datePublished: input.publishedTime ?? undefined,
		dateModified: input.modifiedTime ?? input.publishedTime ?? undefined,
		author: authors.length > 0 ? authors : undefined,
		publisher: {
			"@type": "Organization",
			name: input.siteName,
			url: input.siteUrl,
		},
		inLanguage: input.inLanguage ?? "ar",
		keywords: input.tags && input.tags.length > 0 ? input.tags.join(", ") : undefined,
	};
}

interface WebSiteJsonLdInput {
	siteUrl: string;
	siteName: string;
	siteTagline?: string;
	inLanguage?: string;
}

export function buildWebSiteJsonLd(input: WebSiteJsonLdInput): Record<string, unknown> {
	return {
		"@context": "https://schema.org",
		"@type": "WebSite",
		url: input.siteUrl,
		name: input.siteName,
		description: input.siteTagline || undefined,
		inLanguage: input.inLanguage ?? "ar",
		potentialAction: {
			"@type": "SearchAction",
			target: {
				"@type": "EntryPoint",
				urlTemplate: `${input.siteUrl}/search?q={search_term_string}`,
			},
			"query-input": "required name=search_term_string",
		},
	};
}

/**
 * Safe JSON-LD serialization: HTML-escape "<" so a user-supplied string
 * like "</script>" inside a title can't break out of the script tag.
 */
export function serializeJsonLd(data: Record<string, unknown>): string {
	return JSON.stringify(data).replace(/</g, "\\u003c");
}
