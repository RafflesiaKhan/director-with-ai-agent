import { type CSSProperties, useEffect } from "react";
import { DraggableItem } from "@/components/editor/panels/assets/draggable-item";
import { PanelView } from "@/components/editor/panels/assets/views/base-panel";
import { useEditor } from "@/editor/use-editor";
import { loadFullFont } from "@/fonts/google-fonts";
import { LibraryPageGrid } from "@/openfilm-library/components/page-grid";
import { LibraryTextMotions } from "@/openfilm-library/components/text-motions";
import { libraryTextPresets } from "@/openfilm-library/text-styles";
import { SYSTEM_FONTS } from "@/fonts/system-fonts";
import {
	type TextPreset,
	TEXT_PRESETS,
	textPresetElement,
} from "@/text/presets";
import { DEFAULTS } from "@/timeline/defaults";
import { buildTextElement } from "@/timeline/element-utils";
import type { MediaTime } from "@/wasm";

export function TextView() {
	const editor = useEditor();
	const canvasSize = useEditor(
		(editor) => editor.project.getActive().settings.canvasSize,
	);

	const wordStyles = libraryTextPresets(canvasSize.height);
	const families = [
		...new Set(
			[...TEXT_PRESETS, ...wordStyles].map(({ style }) => style.fontFamily),
		),
	].join("|");

	useEffect(() => {
		// Load preset fonts so the tiles preview in their real typeface.
		for (const family of families.split("|"))
			if (family && !SYSTEM_FONTS.has(family)) void loadFullFont({ family });
	}, [families]);

	const handleAddToTimeline = async ({
		currentTime,
		preset,
	}: {
		currentTime: MediaTime;
		preset?: TextPreset;
	}) => {
		const activeScene = editor.scenes.getActiveScene();
		if (!activeScene) return;
		const style = preset
			? textPresetElement({ preset, canvasSize })
			: DEFAULTS.text.element;
		if (style.fontFamily && !SYSTEM_FONTS.has(style.fontFamily))
			await loadFullFont({ family: style.fontFamily });

		const element = buildTextElement({
			raw: style,
			startTime: currentTime,
		});

		editor.timeline.insertElement({
			element,
			placement: { mode: "auto" },
		});
	};

	return (
		<PanelView title="Text">
			<DraggableItem
				name="Default text"
				preview={
					<div className="bg-accent flex size-full items-center justify-center rounded">
						<span className="text-xs select-none">Default text</span>
					</div>
				}
				dragData={{
					id: "temp-text-id",
					type: DEFAULTS.text.element.type,
					name: DEFAULTS.text.element.name,
					content: DEFAULTS.text.element.content,
				}}
				aspectRatio={1}
				onAddToTimeline={({ currentTime }) =>
					void handleAddToTimeline({ currentTime })
				}
				shouldShowLabel={false}
			/>
			<h3 className="mt-4 mb-2 text-sm font-semibold">Text styles</h3>
			<div className="grid grid-cols-2 gap-2">
				{[...TEXT_PRESETS, ...wordStyles].map((preset) => (
					<TextPresetTile
						key={preset.id}
						preset={preset}
						canvasSize={canvasSize}
						onAdd={(currentTime) =>
							void handleAddToTimeline({ currentTime, preset })
						}
					/>
				))}
			</div>
			<LibraryTextMotions />
			<LibraryPageGrid
				kind="title"
				title="Animated titles"
				about="Ready-made moving titles, cards and callouts. Change the words and colours before adding."
			/>
		</PanelView>
	);
}

/** The same outline, shadows and fill in CSS, for the tile. */
function wordArtCss({
	outline,
	shadows,
	gradient,
}: TextPreset["style"]): CSSProperties {
	const glows = shadows
		?.map(({ x, y, blur, color }) => `${x}em ${y}em ${blur}em ${color}`)
		.join(", ");
	return {
		...(outline
			? {
					WebkitTextStroke: `${outline.widthRatio}em ${outline.color}`,
					paintOrder: "stroke fill",
				}
			: {}),
		// A shadow would show through letters that are filled with a gradient.
		...(glows && !gradient ? { textShadow: glows } : {}),
		...(gradient
			? {
					background: `linear-gradient(${gradient.angle}deg, ${gradient.stops
						.map(({ at, color }) => `${color} ${at * 100}%`)
						.join(", ")}) text`,
					color: "transparent",
				}
			: {}),
	};
}

function TextPresetTile({
	preset,
	canvasSize,
	onAdd,
}: {
	preset: TextPreset;
	canvasSize: { width: number; height: number };
	onAdd: (currentTime: MediaTime) => void;
}) {
	const { style } = preset;
	const box = style.background?.enabled;
	return (
		<DraggableItem
			name={preset.name}
			preview={
				<div className="flex size-full items-center justify-center overflow-hidden rounded bg-neutral-800 px-1">
					<span
						className="truncate text-center select-none"
						style={{
							fontFamily: `"${style.fontFamily}", sans-serif`,
							fontWeight: style.fontWeight === "bold" ? 700 : 400,
							fontStyle: style.fontStyle,
							color: style.color ?? "#ffffff",
							fontSize: Math.min(22, 9 + (style.fontSize ?? 5) * 1.2),
							letterSpacing: style.letterSpacing ? 1 : undefined,
							background: box ? style.background?.color : undefined,
							borderRadius: box ? 4 : undefined,
							padding: box ? "2px 6px" : undefined,
							...wordArtCss(style),
						}}
					>
						{preset.sample}
					</span>
				</div>
			}
			dragData={{
				id: `text-preset-${preset.id}`,
				type: "text",
				name: preset.name,
				content: style.content ?? preset.sample,
				style: textPresetElement({ preset, canvasSize }),
			}}
			aspectRatio={16 / 9}
			containerClassName="w-full"
			onAddToTimeline={({ currentTime }) => onAdd(currentTime)}
		/>
	);
}
