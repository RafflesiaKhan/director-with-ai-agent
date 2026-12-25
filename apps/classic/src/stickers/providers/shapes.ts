import {
	buildGraphicPreviewUrl,
	buildDefaultGraphicInstance,
	graphicsRegistry,
	registerDefaultGraphics,
} from "@/graphics";
import type { ParamValues } from "@/params";
import { buildStickerId, parseStickerId } from "../sticker-id";
import type {
	StickerBrowseResult,
	StickerItem,
	StickerProvider,
	StickerSearchResult,
} from "../types";

const SHAPES_PROVIDER_ID = "shapes";

type ShapeGraphicPreset = {
	shapeKey: string;
	name: string;
	definitionId: string;
	params?: ParamValues;
};

const LEGACY_SHAPE_PRESETS: Record<string, ShapeGraphicPreset> = {
	square: { shapeKey: "square", name: "Square", definitionId: "rectangle" },
	circle: { shapeKey: "circle", name: "Circle", definitionId: "ellipse" },
	triangle: {
		shapeKey: "triangle",
		name: "Triangle",
		definitionId: "polygon",
		params: { sides: 3 },
	},
	hexagon: {
		shapeKey: "hexagon",
		name: "Hexagon",
		definitionId: "polygon",
		params: { sides: 6 },
	},
	diamond: {
		shapeKey: "diamond",
		name: "Diamond",
		definitionId: "polygon",
		params: { sides: 4 },
	},
	star: { shapeKey: "star", name: "Star", definitionId: "star" },
};

const EXTRA_SHAPE_PRESETS: ShapeGraphicPreset[] = [
	...["left", "up", "down"].map((direction) => ({
		shapeKey: `${direction}-arrow`,
		name: `${direction[0].toUpperCase()}${direction.slice(1)} arrow`,
		definitionId: "arrow",
		params: { direction },
	})),
	{
		shapeKey: "rounded-frame",
		name: "Rounded frame",
		definitionId: "rectangle",
		params: {
			fill: "#00000000",
			stroke: "#64748b",
			strokeWidth: 16,
			strokeAlign: "inside",
			cornerRadius: 12,
		},
	},
	{
		shapeKey: "circle-frame",
		name: "Circle frame",
		definitionId: "ellipse",
		params: {
			fill: "#00000000",
			stroke: "#64748b",
			strokeWidth: 24,
			strokeAlign: "inside",
		},
	},
	{
		shapeKey: "hexagon-frame",
		name: "Hexagon frame",
		definitionId: "polygon",
		params: {
			fill: "#00000000",
			stroke: "#64748b",
			strokeWidth: 16,
			strokeAlign: "inside",
			sides: 6,
		},
	},
	{
		shapeKey: "diamond-frame",
		name: "Diamond frame",
		definitionId: "polygon",
		params: {
			fill: "#00000000",
			stroke: "#64748b",
			strokeWidth: 16,
			strokeAlign: "inside",
			sides: 4,
		},
	},
	{
		shapeKey: "rounded-square",
		name: "Rounded square",
		definitionId: "rectangle",
		params: { cornerRadius: 12 },
	},
	{
		shapeKey: "soft-square",
		name: "Soft square",
		definitionId: "rectangle",
		params: { cornerRadius: 30 },
	},
	{
		shapeKey: "square-outline",
		name: "Square outline",
		definitionId: "rectangle",
		params: { fill: "#00000000", stroke: "#64748b", strokeWidth: 8 },
	},
	{
		shapeKey: "circle-outline",
		name: "Circle outline",
		definitionId: "ellipse",
		params: { fill: "#00000000", stroke: "#64748b", strokeWidth: 8 },
	},
	{
		shapeKey: "triangle",
		name: "Triangle",
		definitionId: "polygon",
		params: { sides: 3 },
	},
	{
		shapeKey: "diamond",
		name: "Diamond",
		definitionId: "polygon",
		params: { sides: 4 },
	},
	{
		shapeKey: "hexagon",
		name: "Hexagon",
		definitionId: "polygon",
		params: { sides: 6 },
	},
	{
		shapeKey: "heptagon",
		name: "Heptagon",
		definitionId: "polygon",
		params: { sides: 7 },
	},
	{
		shapeKey: "octagon",
		name: "Octagon",
		definitionId: "polygon",
		params: { sides: 8 },
	},
	{
		shapeKey: "nonagon",
		name: "Nonagon",
		definitionId: "polygon",
		params: { sides: 9 },
	},
	{
		shapeKey: "decagon",
		name: "Decagon",
		definitionId: "polygon",
		params: { sides: 10 },
	},
	{
		shapeKey: "dodecagon",
		name: "Dodecagon",
		definitionId: "polygon",
		params: { sides: 12 },
	},
	{
		shapeKey: "rounded-triangle",
		name: "Rounded triangle",
		definitionId: "polygon",
		params: { sides: 3, cornerRadius: 20 },
	},
	{
		shapeKey: "three-point-star",
		name: "Three-point star",
		definitionId: "star",
		params: { points: 3 },
	},
	{
		shapeKey: "four-point-star",
		name: "Four-point star",
		definitionId: "star",
		params: { points: 4 },
	},
	{
		shapeKey: "six-point-star",
		name: "Six-point star",
		definitionId: "star",
		params: { points: 6 },
	},
	{
		shapeKey: "eight-point-star",
		name: "Eight-point star",
		definitionId: "star",
		params: { points: 8 },
	},
	{
		shapeKey: "twelve-point-star",
		name: "Twelve-point star",
		definitionId: "star",
		params: { points: 12 },
	},
	{
		shapeKey: "sparkle",
		name: "Sparkle",
		definitionId: "star",
		params: { points: 4, depth: 20 },
	},
	{
		shapeKey: "sunburst",
		name: "Sunburst",
		definitionId: "star",
		params: { points: 12, depth: 78 },
	},
];

function getShapePresets(): ShapeGraphicPreset[] {
	registerDefaultGraphics();
	return [
		...graphicsRegistry.getAll().map((definition) => ({
			shapeKey: definition.id,
			name:
				definition.id === "rectangle"
					? "Square"
					: definition.id === "ellipse"
						? "Circle"
						: definition.id === "polygon"
							? "Pentagon"
							: definition.name,
			definitionId: definition.id,
		})),
		...EXTRA_SHAPE_PRESETS,
	];
}

function getShapePreset({
	shapeKey,
}: {
	shapeKey: string;
}): ShapeGraphicPreset | null {
	return (
		getShapePresets().find((preset) => preset.shapeKey === shapeKey) ??
		LEGACY_SHAPE_PRESETS[shapeKey] ??
		null
	);
}

function getShapeParams({
	preset,
}: {
	preset: ShapeGraphicPreset;
}): ParamValues {
	return {
		...buildDefaultGraphicInstance({ definitionId: preset.definitionId })
			.params,
		...preset.params,
	};
}

export function parseShapeStickerId({
	stickerId,
}: {
	stickerId: string;
}): ShapeGraphicPreset | null {
	try {
		const { providerId, providerValue } = parseStickerId({ stickerId });
		if (providerId !== SHAPES_PROVIDER_ID) return null;
		return getShapePreset({ shapeKey: providerValue });
	} catch {
		return null;
	}
}

function buildShapeUrl({ shapeKey }: { shapeKey: string }): string {
	const preset = getShapePreset({ shapeKey });
	if (!preset) {
		return buildGraphicPreviewUrl({ definitionId: "rectangle" });
	}
	return buildGraphicPreviewUrl({
		definitionId: preset.definitionId,
		params: {
			...getShapeParams({ preset }),
			fill: preset.params?.fill ?? "#64748b",
			stroke: "#64748b",
		},
	});
}

function toStickerItem({
	preset,
}: {
	preset: ShapeGraphicPreset;
}): StickerItem {
	return {
		id: buildStickerId({
			providerId: SHAPES_PROVIDER_ID,
			providerValue: preset.shapeKey,
		}),
		provider: SHAPES_PROVIDER_ID,
		name: preset.name,
		previewUrl: buildShapeUrl({ shapeKey: preset.shapeKey }),
		metadata: {
			definitionId: preset.definitionId,
			params: preset.params ?? {},
		},
	};
}

function filterShapesByQuery({
	query,
}: {
	query: string;
}): ShapeGraphicPreset[] {
	const normalizedQuery = query.trim().toLowerCase();
	const presets = getShapePresets();
	if (!normalizedQuery) {
		return presets;
	}

	return presets.filter((preset) => {
		return (
			preset.name.toLowerCase().includes(normalizedQuery) ||
			preset.shapeKey.includes(normalizedQuery) ||
			preset.definitionId.includes(normalizedQuery)
		);
	});
}

function paginateShapes({
	shapes,
	options,
}: {
	shapes: ShapeGraphicPreset[];
	options?: { page?: number; limit?: number };
}): { items: ShapeGraphicPreset[]; hasMore: boolean; total: number } {
	const page = Math.max(1, options?.page ?? 1);
	const limit = Math.max(1, options?.limit ?? getShapePresets().length);
	const startIndex = (page - 1) * limit;
	const endIndex = startIndex + limit;
	const pagedItems = shapes.slice(startIndex, endIndex);
	return {
		items: pagedItems,
		hasMore: endIndex < shapes.length,
		total: shapes.length,
	};
}

export const shapesProvider: StickerProvider = {
	id: SHAPES_PROVIDER_ID,
	async search({
		query,
		options,
	}: {
		query: string;
		options?: { limit?: number };
	}): Promise<StickerSearchResult> {
		const filteredShapes = filterShapesByQuery({ query });
		const paged = paginateShapes({
			shapes: filteredShapes,
			options: { page: 1, limit: options?.limit ?? getShapePresets().length },
		});
		return {
			items: paged.items.map((preset) => toStickerItem({ preset })),
			total: paged.total,
			hasMore: paged.hasMore,
		};
	},
	async browse({
		options,
	}: {
		options?: { page?: number; limit?: number };
	}): Promise<StickerBrowseResult> {
		const paged = paginateShapes({
			shapes: getShapePresets(),
			options,
		});
		if (options?.limit != null)
			return {
				sections: [
					{
						id: "all",
						items: paged.items.map((preset) => toStickerItem({ preset })),
						hasMore: paged.hasMore,
						layout: "grid",
					},
				],
			};
		return {
			sections: [
				{
					id: "basic",
					title: "Basic shapes",
					definitionIds: ["rectangle", "ellipse"],
				},
				{ id: "polygons", title: "Polygons", definitionIds: ["polygon"] },
				{ id: "stars", title: "Stars & bursts", definitionIds: ["star"] },
				{ id: "arrows", title: "Arrows", definitionIds: ["arrow"] },
				{ id: "frames", title: "Outline frames", definitionIds: [] },
			].map(({ id, title, definitionIds }) => ({
				id,
				title,
				layout: "grid" as const,
				items: paged.items
					.filter((preset) =>
						id === "frames"
							? preset.shapeKey.endsWith("-frame")
							: !preset.shapeKey.endsWith("-frame") &&
								definitionIds.includes(preset.definitionId),
					)
					.map((preset) => toStickerItem({ preset })),
			})),
		};
	},
	resolveUrl({
		stickerId,
	}: {
		stickerId: string;
		options?: { width?: number; height?: number };
	}): string {
		const preset = parseShapeStickerId({ stickerId });
		return buildShapeUrl({ shapeKey: preset?.shapeKey ?? "rectangle" });
	},
};
