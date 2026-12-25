import { z } from "zod";
import type { StickerItem, StickerProvider } from "../types";

export const IMGFLIP_TEMPLATES_URL = "https://api.imgflip.com/get_memes";
export const MAX_MEME_BYTES = 10 * 1024 * 1024;

const templateSchema = z.object({
	id: z.string().regex(/^\d{1,12}$/),
	name: z.string().trim().min(1).max(200),
	url: z.string(),
	width: z.number().int().positive(),
	height: z.number().int().positive(),
	box_count: z.number().int().nonnegative(),
});
export type MemeTemplate = z.infer<typeof templateSchema>;

export function isImgflipImageUrl(value: string) {
	try {
		const url = new URL(value);
		return (
			url.protocol === "https:" &&
			url.hostname === "i.imgflip.com" &&
			!url.username &&
			!url.password &&
			!url.port &&
			/^\/[a-z0-9]+\.(jpg|png)$/i.test(url.pathname)
		);
	} catch {
		return false;
	}
}

export function normalizeTemplates(value: unknown): MemeTemplate[] {
	const parsed = z
		.object({
			success: z.literal(true),
			data: z.object({ memes: z.array(z.unknown()).max(500) }),
		})
		.safeParse(value);
	if (!parsed.success) throw new Error("Meme templates are unavailable.");
	return parsed.data.data.memes.flatMap((item) => {
		const template = templateSchema.safeParse(item);
		return template.success && isImgflipImageUrl(template.data.url)
			? [template.data]
			: [];
	});
}

let templates: Promise<MemeTemplate[]> | null = null;
const imageUrls = new Map<string, string>();

export function loadMemeTemplates(): Promise<MemeTemplate[]> {
	templates ??= fetch(IMGFLIP_TEMPLATES_URL, {
		signal: AbortSignal.timeout(15000),
	})
		.then(async (response) => {
			if (!response.ok)
				throw new Error(
					`Imgflip is unavailable (HTTP ${response.status}). Try again later.`,
				);
			const list = normalizeTemplates(await response.json());
			for (const item of list) imageUrls.set(`memes:${item.id}`, item.url);
			return list;
		})
		.catch((error) => {
			templates = null;
			throw error;
		});
	return templates;
}

export function resetMemeTemplates() {
	templates = null;
	imageUrls.clear();
}

function toSticker(template: MemeTemplate): StickerItem {
	return {
		id: `memes:${template.id}`,
		provider: "memes",
		name: template.name,
		previewUrl: template.url,
		metadata: {
			width: template.width,
			height: template.height,
			boxCount: template.box_count,
		},
	};
}

export async function getMemeTemplate(stickerId: string) {
	const template = (await loadMemeTemplates()).find(
		(item) => `memes:${item.id}` === stickerId,
	);
	if (!template) throw new Error("This meme template is no longer listed.");
	return template;
}

export const memesProvider: StickerProvider = {
	id: "memes",
	async search({ query, options }) {
		const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
		const matches = (await loadMemeTemplates()).filter((item) =>
			words.every((word) => `${item.name} meme`.toLowerCase().includes(word)),
		);
		const items = matches
			.slice(0, options?.limit ?? matches.length)
			.map(toSticker);
		return {
			items,
			total: matches.length,
			hasMore: items.length < matches.length,
		};
	},
	async browse({ options }) {
		const all = await loadMemeTemplates();
		return {
			sections: [
				{
					id: "memes-popular",
					title: `Popular templates · ${all.length}`,
					items: all.slice(0, options?.limit ?? all.length).map(toSticker),
					layout: "grid" as const,
				},
			],
		};
	},
	resolveUrl({ stickerId }) {
		const url = imageUrls.get(stickerId);
		if (!url) throw new Error("Meme templates are not loaded yet.");
		return url;
	},
};

export async function createMemeFile(stickerId: string): Promise<File> {
	const template = await getMemeTemplate(stickerId);
	const response = await fetch(template.url, {
		signal: AbortSignal.timeout(20000),
	});
	if (!response.ok)
		throw new Error("Could not download this meme template. Please retry.");
	const type = response.headers.get("content-type")?.split(";")[0].trim();
	if (type !== "image/jpeg" && type !== "image/png")
		throw new Error("Imgflip returned an unsupported image type.");
	if (Number(response.headers.get("content-length")) > MAX_MEME_BYTES)
		throw new Error("This meme image is larger than 10 MB.");
	const bytes = await response.arrayBuffer();
	if (bytes.byteLength > MAX_MEME_BYTES || bytes.byteLength < 8)
		throw new Error("This meme image is invalid.");
	const name = template.name.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");
	return new File(
		[bytes],
		`${name.slice(0, 80) || "meme"}.${type === "image/png" ? "png" : "jpg"}`,
		{ type },
	);
}
