import { buildStickerId, parseStickerId } from "../sticker-id";
import type { StickerItem, StickerProvider } from "../types";

const collections = {
	lucide: {
		name: "Lucide",
		license: "ISC",
		licenseUrl: "https://github.com/lucide-icons/lucide/blob/main/LICENSE",
	},
	mdi: {
		name: "Material Design Icons",
		license: "Apache-2.0",
		licenseUrl:
			"https://github.com/Templarian/MaterialDesign/blob/master/LICENSE",
	},
	"simple-icons": {
		name: "Simple Icons",
		license: "Per-brand terms",
		licenseUrl:
			"https://github.com/simple-icons/simple-icons/blob/develop/DISCLAIMER.md",
	},
};

export function getIconDetails(stickerId: string) {
	const { providerId, providerValue } = parseStickerId({ stickerId });
	const match = /^(lucide|mdi|simple-icons):([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(
		providerValue,
	);
	if (
		!match ||
		!["icons", "logos"].includes(providerId) ||
		(providerId === "logos") !== (match[1] === "simple-icons")
	) {
		throw new Error("Unsupported icon ID.");
	}
	const prefix = match[1] as keyof typeof collections;
	const name = match[2];
	return {
		prefix,
		...collections[prefix],
		collection: collections[prefix].name,
		slug: name,
		url: `https://icon-sets.iconify.design/${prefix}/${name}/`,
	};
}

export function iconSvgUrl(stickerId: string, color = "#64748b") {
	if (!/^#[0-9a-f]{6}$/i.test(color))
		throw new Error("Choose a six-digit hex colour.");
	const { prefix, slug } = getIconDetails(stickerId);
	return `https://api.iconify.design/${prefix}/${slug}.svg?height=1024&color=${encodeURIComponent(color)}`;
}

function toItem(providerId: "icons" | "logos", value: string): StickerItem {
	const id = buildStickerId({ providerId, providerValue: value });
	const details = getIconDetails(id);
	return {
		id,
		provider: providerId,
		name: details.slug.replaceAll("-", " "),
		previewUrl: iconSvgUrl(id),
		metadata: details,
	};
}

export function createIconifyProvider(
	id: "icons" | "logos",
	prefixes: string[],
	samples: string[],
): StickerProvider {
	let catalogue: Promise<string[]> | undefined;
	async function loadLogoCatalogue() {
		const response = await fetch(
			"https://api.iconify.design/collection?prefix=simple-icons",
			{
				signal: AbortSignal.timeout(10000),
			},
		);
		if (!response.ok)
			throw new Error(
				`Logo catalogue unavailable (HTTP ${response.status}). Try again.`,
			);
		const data = await response.json();
		if (
			!data ||
			data.prefix !== "simple-icons" ||
			(data.categories != null &&
				(typeof data.categories !== "object" || Array.isArray(data.categories)))
		) {
			throw new Error("The logo service returned an invalid catalogue.");
		}
		const groups: unknown[] = [
			data.uncategorized ?? [],
			...Object.values(data.categories ?? {}),
		];
		if (
			!groups.every(
				(group) =>
					Array.isArray(group) &&
					group.every(
						(name: unknown) =>
							typeof name === "string" &&
							/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name),
					),
			)
		) {
			throw new Error("The logo service returned an invalid catalogue.");
		}
		const names = [...new Set((groups as string[][]).flat())].sort();
		if (!names.length)
			throw new Error("The logo service returned an empty catalogue.");
		const values = names.map((name) => `simple-icons:${name}`);
		return [
			...new Set([
				...samples.filter((value) => values.includes(value)),
				...values,
			]),
		];
	}
	return {
		id,
		async search({ query, options }) {
			if (!query.trim()) return { items: [], total: 0, hasMore: false };
			const params = new URLSearchParams({
				query: query.trim(),
				prefixes: prefixes.join(","),
				limit: String(Math.max(1, Math.min(options?.limit ?? 60, 100))),
			});
			const response = await fetch(
				`https://api.iconify.design/search?${params}`,
				{ signal: AbortSignal.timeout(10000) },
			);
			if (!response.ok)
				throw new Error(
					`Icon search unavailable (HTTP ${response.status}). Try again.`,
				);
			const data = await response.json();
			if (
				!data ||
				!Array.isArray(data.icons) ||
				!data.icons.every((value: unknown) => typeof value === "string") ||
				typeof data.total !== "number" ||
				!Number.isFinite(data.total) ||
				data.total < 0
			) {
				throw new Error("The icon service returned an invalid search result.");
			}
			const items = (data.icons as string[])
				.slice(0, 100)
				.filter((value) => prefixes.includes(value.split(":")[0]))
				.map((value) => toItem(id, value));
			return { items, total: data.total, hasMore: data.total > items.length };
		},
		async browse({ options }) {
			if (id === "icons" && options?.limit == null) {
				return {
					sections: Object.entries(iconGroups).map(([title, names]) => ({
						id: title.toLowerCase(),
						title,
						items: names.map((name) => toItem("icons", `lucide:${name}`)),
						layout: "grid" as const,
					})),
				};
			}
			let values = samples;
			if (id === "logos" && options?.limit == null) {
				catalogue ??= loadLogoCatalogue().catch((error) => {
					catalogue = undefined;
					throw error;
				});
				values = await catalogue;
			}
			const items = values
				.slice(0, options?.limit ?? values.length)
				.map((value) => toItem(id, value));
			return {
				sections: [
					{
						id,
						title:
							id === "logos" && options?.limit == null
								? `${items.length.toLocaleString()} logos`
								: undefined,
						items,
						layout: "grid",
					},
				],
			};
		},
		resolveUrl({ stickerId }) {
			return iconSvgUrl(stickerId);
		},
	};
}

const iconGroups = {
	Technology: [
		"laptop",
		"code",
		"database",
		"cpu",
		"smartphone",
		"server",
		"cloud",
		"terminal",
	],
	Communication: [
		"mail",
		"message-circle",
		"mic",
		"video",
		"phone",
		"wifi",
		"globe",
		"send",
	],
	Creative: [
		"image",
		"palette",
		"camera",
		"pen-tool",
		"type",
		"brush",
		"layers",
		"scissors",
	],
	Everyday: [
		"briefcase",
		"calendar",
		"users",
		"lightbulb",
		"target",
		"clock",
		"book-open",
		"graduation-cap",
	],
};

export const iconsProvider = createIconifyProvider(
	"icons",
	["lucide", "mdi"],
	Object.values(iconGroups)
		.flat()
		.map((name) => `lucide:${name}`),
);
