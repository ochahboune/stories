import cloudflare from "@astrojs/cloudflare";
import react from "@astrojs/react";
import { d1, r2, sandbox } from "@emdash-cms/cloudflare";
import webhookNotifier from "@emdash-cms/plugin-webhook-notifier";
import { defineConfig, fontProviders } from "astro/config";
import emdash from "emdash/astro";

export default defineConfig({
	output: "server",
	adapter: cloudflare(),
	image: {
		layout: "constrained",
		responsiveStyles: true,
	},
	integrations: [
		react(),
		emdash({
			database: d1({ binding: "DB", session: "auto" }),
			storage: r2({ binding: "MEDIA" }),
			sandboxed: [webhookNotifier],
			sandboxRunner: sandbox(),
			marketplace: "https://marketplace.emdashcms.com",
		}),
	],
	fonts: [
		{
			/*
			 * Closest free equivalent to Al Jazeera's proprietary
			 * "Al-Jazeera" typeface -- same modern humanist Arabic feel,
			 * generous aperture, moderate contrast. Swap here if you have
			 * a licensed self-hosted copy of Al-Jazeera.
			 */
			provider: fontProviders.google(),
			name: "IBM Plex Sans Arabic",
			cssVariable: "--font-body",
			weights: [400, 500, 600, 700],
			subsets: ["arabic", "latin"],
			display: "swap",
			fallbacks: [
				"-apple-system",
				"BlinkMacSystemFont",
				"Segoe UI",
				"Tahoma",
				"Arial",
				"sans-serif",
			],
		},
		{
			provider: fontProviders.google(),
			name: "JetBrains Mono",
			cssVariable: "--font-mono",
			weights: [400, 500],
			fallbacks: ["monospace"],
		},
	],
	devToolbar: { enabled: false },
});
