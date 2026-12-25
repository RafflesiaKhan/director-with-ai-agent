import rehypeParse from "rehype-parse";
import { unified } from "unified";
import { z } from "zod";
import {
	isMusicAudioUrl,
	musicItemSchema,
	type MusicItem,
	type MusicRequest,
} from "./types";

export const MUSIC_USER_AGENT = "DirectorWithAIAgent/0.1 (local video editor)";
const openverseItem = z.object({
	id: z.string().uuid(),
	title: z.string().nullish(),
	creator: z.string().nullish(),
	foreign_landing_url: z.string(),
	url: z.string(),
	license: z.string(),
	license_version: z.string().nullish(),
	license_url: z.string(),
	attribution: z.string().nullish(),
	duration: z.number().nonnegative().nullish(),
	category: z.string().nullish(),
	mature: z.boolean().optional(),
});
const wikiPage = z
	.object({
		pageid: z.number().int().positive(),
		title: z.string(),
		index: z.number().optional(),
		videoinfo: z
			.array(
				z
					.object({
						url: z.string(),
						descriptionurl: z.string(),
						duration: z.number().nonnegative().optional(),
						width: z.number().optional(),
						height: z.number().optional(),
						extmetadata: z
							.record(
								z.string(),
								z
									.object({ value: z.union([z.string(), z.number()]) })
									.passthrough(),
							)
							.optional(),
						derivatives: z
							.array(
								z.object({ src: z.string(), type: z.string() }).passthrough(),
							)
							.optional(),
					})
					.passthrough(),
			)
			.optional(),
	})
	.passthrough();

type TextNode = {
	type: string;
	value?: string;
	tagName?: string;
	children?: TextNode[];
};
export function metadataText(html: string) {
	const tree = unified().use(rehypeParse, { fragment: true }).parse(html);
	const text = (node: TextNode): string =>
		["script", "style"].includes(node.tagName ?? "")
			? ""
			: node.type === "text"
				? (node.value ?? "")
				: (node.children ?? []).map(text).join(" ");
	return text(tree).replace(/\s+/g, " ").trim();
}
function publicUrl(value: string) {
	try {
		const u = new URL(value);
		return u.protocol === "https:" && !u.username && !u.password && !u.port;
	} catch {
		return false;
	}
}
export function supportedMusicLicense(url: string) {
	try {
		const u = new URL(
			url.startsWith("//") ? `https:${url}` : url.replace(/^http:/, "https:"),
		);
		if (u.hostname !== "creativecommons.org" || !publicUrl(u.href)) return null;
		const match = u.pathname.match(
			/^\/licenses\/(by|by-sa)\/(1\.0|2\.0|2\.5|3\.0|4\.0)\/?$/,
		);
		if (match)
			return { name: `CC ${match[1].toUpperCase()} ${match[2]}`, url: u.href };
		if (/^\/publicdomain\/(zero|mark)\/1\.0(?:\/|$)/.test(u.pathname))
			return {
				name: u.pathname.includes("/zero/") ? "CC0 1.0" : "Public domain",
				url: u.href,
			};
		return null;
	} catch {
		return null;
	}
}
export function normalizeOpenverse(value: unknown): MusicItem | null {
	const parsed = openverseItem.safeParse(value);
	if (!parsed.success) return null;
	const item = parsed.data;
	if (
		item.mature ||
		item.category !== "music" ||
		!["cc0", "pdm", "by", "by-sa"].includes(item.license)
	)
		return null;
	const license = supportedMusicLicense(item.license_url);
	if (
		!license ||
		!isMusicAudioUrl(item.url) ||
		!publicUrl(item.foreign_landing_url)
	)
		return null;
	const title = item.title?.trim() || "Untitled music";
	const creator = item.creator?.trim() || "Unknown creator — check source";
	return musicItemSchema.parse({
		id: item.id,
		provider: "openverse",
		title,
		creator,
		url: item.foreign_landing_url,
		audioUrl: item.url,
		license: license.name,
		licenseUrl: license.url,
		attribution: `${item.attribution ? metadataText(item.attribution) : `${title} — ${creator}. ${license.name}: ${license.url}`} Source: ${item.foreign_landing_url}`,
		duration: item.duration == null ? undefined : item.duration / 1000,
	});
}
export function normalizeWikimedia(value: unknown): MusicItem | null {
	const parsed = wikiPage.safeParse(value);
	if (!parsed.success) return null;
	const page = parsed.data;
	const info = page.videoinfo?.[0];
	if (!info || (info.width ?? 0) > 0 || (info.height ?? 0) > 0) return null;
	const meta = (key: string) => String(info.extmetadata?.[key]?.value ?? "");
	const license = supportedMusicLicense(meta("LicenseUrl"));
	if (!license || meta("Restrictions").trim()) return null;
	const audioUrl =
		info.derivatives?.find((item) => item.type === "audio/mpeg")?.src ??
		info.url;
	if (!isMusicAudioUrl(audioUrl) || !publicUrl(info.descriptionurl))
		return null;
	const title =
		metadataText(meta("ObjectName")) || page.title.replace(/^File:/, "");
	const creator =
		metadataText(meta("Artist")) || "Unknown creator — check source";
	const notices = ["Credit", "Attribution", "Copyright", "Permission"]
		.map((key) => metadataText(meta(key)))
		.filter(Boolean)
		.join(". ");
	return musicItemSchema.parse({
		id: String(page.pageid),
		provider: "wikimedia",
		title,
		creator,
		url: info.descriptionurl,
		audioUrl,
		license: license.name,
		licenseUrl: license.url,
		attribution: `${title} — ${creator}. ${license.name}: ${license.url}. ${notices} Source: ${info.descriptionurl}`,
		duration: info.duration,
	});
}
export async function musicJson(
	url: URL | string,
	signal?: AbortSignal,
): Promise<unknown> {
	const response = await fetch(url, {
		headers: { "User-Agent": MUSIC_USER_AGENT },
		signal: signal ?? AbortSignal.timeout(20000),
		redirect: "error",
		cache: "no-store",
	});
	if (!response.ok)
		throw new Error(
			response.status === 429
				? "Music search limit reached. Wait before trying again."
				: `Music provider unavailable (HTTP ${response.status}). Try again later.`,
		);
	return response.json();
}
function wikiUrl() {
	return new URL("https://commons.wikimedia.org/w/api.php");
}
const wikiParams = {
	action: "query",
	format: "json",
	formatversion: "2",
	prop: "videoinfo",
	viprop: "url|derivatives|extmetadata|size",
	vimetadataversion: "2",
	viextmetadatalanguage: "en",
};
export async function searchMusic(input: MusicRequest, signal?: AbortSignal) {
	if (input.provider === "openverse") {
		const url = new URL("https://api.openverse.org/v1/audio/");
		url.search = new URLSearchParams({
			q: input.query,
			category: "music",
			license: "cc0,pdm,by,by-sa",
			license_type: "commercial,modification",
			page: String(input.page),
			page_size: "12",
		}).toString();
		const data = z
			.object({
				results: z.array(z.unknown()).max(12),
				page_count: z.number().int().nonnegative(),
			})
			.parse(await musicJson(url, signal));
		return {
			items: data.results
				.map(normalizeOpenverse)
				.filter((item): item is MusicItem => item !== null),
			hasMore: input.page < data.page_count,
		};
	}
	const url = wikiUrl();
	url.search = new URLSearchParams({
		...wikiParams,
		generator: "search",
		gsrnamespace: "6",
		gsrsearch: `${input.query} filetype:audio`,
		gsrlimit: "12",
		gsroffset: String((input.page - 1) * 12),
	}).toString();
	const data = z
		.object({
			error: z.unknown().optional(),
			query: z.object({ pages: z.array(wikiPage).max(12) }).optional(),
			continue: z.object({ gsroffset: z.number() }).passthrough().optional(),
		})
		.parse(await musicJson(url, signal));
	if (data.error)
		throw new Error("Music provider unavailable. Try another search.");
	return {
		items: (data.query?.pages ?? [])
			.sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
			.map(normalizeWikimedia)
			.filter((item): item is MusicItem => item !== null),
		hasMore: Boolean(data.continue),
	};
}
export async function resolveMusicItem(
	provider: MusicItem["provider"],
	id: string,
	signal?: AbortSignal,
) {
	if (provider === "openverse")
		return normalizeOpenverse(
			await musicJson(`https://api.openverse.org/v1/audio/${id}/`, signal),
		);
	const url = wikiUrl();
	url.search = new URLSearchParams({ ...wikiParams, pageids: id }).toString();
	const data = z
		.object({ query: z.object({ pages: z.array(z.unknown()) }) })
		.parse(await musicJson(url, signal));
	return normalizeWikimedia(data.query.pages[0]);
}
