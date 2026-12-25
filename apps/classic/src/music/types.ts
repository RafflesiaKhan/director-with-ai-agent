import { z } from "zod";
export const musicRequestSchema = z.object({
	provider: z.enum(["openverse", "wikimedia"]),
	query: z.string().trim().min(1).max(300),
	page: z.coerce.number().int().min(1).max(50).default(1),
});
export type MusicRequest = z.infer<typeof musicRequestSchema>;
export const musicIdSchema = z
	.object({
		provider: z.enum(["openverse", "wikimedia"]),
		id: z.string().max(100),
	})
	.refine((value) =>
		value.provider === "openverse"
			? /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value.id)
			: /^[1-9][0-9]{0,11}$/.test(value.id),
	);
export const musicItemSchema = z.object({
	id: z.string(),
	provider: z.enum(["openverse", "wikimedia"]),
	title: z.string(),
	creator: z.string(),
	url: z.string().url(),
	audioUrl: z.string().url(),
	license: z.string(),
	licenseUrl: z.string().url(),
	attribution: z.string(),
	duration: z.number().nonnegative().optional(),
});
export type MusicItem = z.infer<typeof musicItemSchema>;
export const musicResultSchema = z.object({
	items: z.array(musicItemSchema).max(12),
	hasMore: z.boolean(),
});
export type MusicResult = z.infer<typeof musicResultSchema>;
export function musicFileUrl(item: Pick<MusicItem, "provider" | "id">) {
	return `/api/music/file?${new URLSearchParams(item)}`;
}
export function isMusicAudioUrl(value: string) {
	try {
		const u = new URL(value);
		if (u.protocol !== "https:" || u.username || u.password || u.port)
			return false;
		return (
			(u.hostname === "upload.wikimedia.org" &&
				u.pathname.startsWith("/wikipedia/commons/")) ||
			(/^prod-[0-9]+\.storage\.jamendo\.com$/.test(u.hostname) &&
				/^\d+$/.test(u.searchParams.get("trackid") ?? "")) ||
			(u.hostname === "ccmixter.org" && u.pathname.startsWith("/content/")) ||
			(u.hostname === "files.freemusicarchive.org" &&
				u.pathname.startsWith("/storage/"))
		);
	} catch {
		return false;
	}
}
