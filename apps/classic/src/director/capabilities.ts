import type { Tab } from "@/components/editor/panels/assets/assets-panel-store";

type Capability = {
	label: string;
	purpose: string;
	agentTools: string[];
	status: "agent-ready" | "adapter-pending";
	requirements: string;
};
export const editorCapabilities: Record<Tab, Capability> = {
	media: {
		label: "Media",
		purpose:
			"Import and organize video, images and audio. Director can search existing asset metadata and place a discovered asset as a new independent clip.",
		agentTools: ["read_project", "search_project_media", "add_project_media"],
		status: "agent-ready",
		requirements:
			"Existing project files only; no import, content inspection, trimming, generation or automatic Production links. Images require a duration; audio/video use full measured source up to 600 seconds.",
	},
	production: {
		label: "Production draft",
		purpose:
			"Review the saved story, narration, scene directions and illustration controls in the left toolbar while continuing Director chat.",
		agentTools: [
			"read_draft",
			"read_series",
			"read_guideline",
			"use_series",
			"use_style",
			"place_draft",
			"save_shot_list",
			"save_scene_prompt",
			"place_scene_image",
			"save_scene_speech",
			"place_scene_voiceover",
			"review_scene_voiceover_fit",
		],
		status: "agent-ready",
		requirements:
			"Story revisions use the Story Director specialist. Image/voice generation requires explicit individual controls or Production draft batch Review/Start; chat tools prepare metadata and place existing assets but cannot start generation. Batch review shows missing/reusable outputs and image list credits.",
	},
	"stock-media": {
		label: "Stock Media",
		purpose:
			"Manual stock photo/video search: Pexels and Pixabay with keys, and keyless Openverse CC0/public-domain photos, including backgrounds.",
		agentTools: [],
		status: "adapter-pending",
		requirements:
			"Search, preview, licence capture and import need an agent adapter. Provider availability varies (Pixabay can be blocked by its bot check).",
	},
	sounds: {
		label: "Sounds",
		purpose:
			"Search the bundled SFX Kit and the existing Openverse/Wikimedia music proxy, then add a discovered audio result as a new timeline clip.",
		agentTools: [
			"search_library",
			"add_library_item",
			"search_sfx",
			"search_music",
			"add_library_audio",
		],
		status: "agent-ready",
		requirements:
			"SFX catalogue results include source URL but no separate licence record. Music results require a supported licence and retain attribution. Preview and inspect before adding; no trimming, looping or generation. search_library also finds thousands more sounds and songs (CC0) by plain words.",
	},
	voice: {
		label: "AI Voice",
		purpose:
			"Prepare one saved scene speech block with actor, style and verified expression cues; generate with local Voice Studio or server-key Gemini controls in Production draft, measure and place imported audio beneath the linked scene.",
		agentTools: ["save_scene_speech", "place_scene_voiceover"],
		status: "adapter-pending",
		requirements:
			"Check the selected provider first. Gemini uses saved voice actor, style and performance script; local Voice Studio uses clean narration and engine/voice selection. Chat can save performance and place imported speech; generation requires individual controls or Production draft batch Review/Start. Batch supports selected/all missing speech. Director can review a saved still-scene narration fit; the creator applies it in Production. No automatic retiming, exact pitch or pause milliseconds are promised.",
	},
	elevenlabs: {
		label: "ElevenLabs",
		purpose: "Manual ElevenLabs narration generation and media import.",
		agentTools: [],
		status: "adapter-pending",
		requirements:
			"Uses the configured server-side provider key and manual controls. Director has no ElevenLabs generation/import adapter; paid generation still needs explicit reviewed scope.",
	},
	hyperframes: {
		label: "HyperFrames",
		purpose:
			"Separate motion-graphics extension with its own scoped workspace, model/tool loop, narration and timeline import controls.",
		agentTools: [],
		status: "adapter-pending",
		requirements:
			"Use the extension's own controls. Its file/code tools are not Director permissions; Director cannot start a HyperFrames run or claim rendering without an adapter.",
	},

	"ai-image": {
		label: "AI Image",
		purpose:
			"Prepare saved scene illustration prompts and place imported images into linked blank placeholders. Draft review offers quoted single-image Nano Banana Pro generation through OpenArt.",
		agentTools: ["read_series", "save_scene_prompt", "place_scene_image"],
		status: "adapter-pending",
		requirements:
			"Connect OpenArt in this editor and select a verified character reference. Paid submission requires the creator's one-image quote review; an autonomous generation/batch tool is not exposed. Existing accepted images are preserved.",
	},

	"image-batcher": {
		label: "Image Batcher",
		purpose: "Existing batch-image generation panel.",
		agentTools: [],
		status: "adapter-pending",
		requirements:
			"Needs a batch job/import adapter and creator-authorized generation scope.",
	},
	"youtube-get": {
		label: "YouTube Get",
		purpose: "Existing YouTube media search/retrieval panel.",
		agentTools: [],
		status: "adapter-pending",
		requirements:
			"Network, source-use rights and download/import behavior must be verified through its adapter.",
	},
	text: {
		label: "Text",
		purpose:
			"Manual text creation and editing in Classic, including ready-made text style presets.",
		agentTools: ["search_library", "add_library_item"],
		status: "agent-ready",
		requirements:
			"The agent can add word art as new text or on text clips, text motions and animated titles from search_library. Our own text presets, free text editing and captions stay manual; scene placeholders do not add visible titles.",
	},
	stickers: {
		label: "Elements",
		purpose:
			"Find actual stickers and shapes from the editor's registered providers, then place a chosen result on the timeline.",
		agentTools: [
			"search_library",
			"add_library_item",
			"search_stickers",
			"add_sticker",
			"read_project",
			"undo_last_edit",
		],
		status: "agent-ready",
		requirements:
			"Choose a returned stickerId. Agent search covers flags and shapes only; the panel's icons, logos, illustrations, memes and GIFs are manual imports. Unavailable results must not be invented. search_library also finds emoji and animated stickers.",
	},
	colours: {
		label: "Colours",
		purpose:
			"Manual colour changes for selected native shapes and text in one undoable step.",
		agentTools: [],
		status: "adapter-pending",
		requirements:
			"Selection-aware colour tools are not exposed to the agent yet.",
	},
	effects: {
		label: "Effects",
		purpose:
			"Blur, colour filters and moving overlays, on a clip or as a layer.",
		agentTools: ["search_library", "add_library_item"],
		status: "agent-ready",
		requirements:
			"The agent can add colour filters (to clips or as a layer) and overlays from search_library. Blur and filter strength stay manual.",
	},
	transitions: {
		label: "Transitions",
		purpose:
			"In/Out animations, clip motions and cut transitions, added as keyframes, plus drawn transitions that cover a cut.",
		agentTools: ["search_library", "add_library_item"],
		status: "agent-ready",
		requirements:
			"The agent can add clip motions, cut movements and covering transitions from search_library. Our own presets stay manual, and there is no crossfade: clips never overlap.",
	},
	captions: {
		label: "Captions",
		purpose: "Captions and transcription panel.",
		agentTools: [],
		status: "adapter-pending",
		requirements:
			"Transcription/runtime availability and caption placement need adapters.",
	},
	adjustment: {
		label: "Adjustment",
		purpose: "Manual adjustment controls.",
		agentTools: [],
		status: "adapter-pending",
		requirements:
			"Parameter discovery and apply/inspect/undo tools are not exposed yet.",
	},
	settings: {
		label: "Settings",
		purpose: "Project canvas, frame rate and background controls.",
		agentTools: [],
		status: "adapter-pending",
		requirements:
			"The editor has color controls, but the agent's current transparent-placeholder tool does not set background colors.",
	},
};
export function listEditorCapabilities() {
	return {
		extensions: Object.entries(editorCapabilities).map(([id, value]) => ({
			id,
			...value,
		})),
		timeline: {
			agentTools: ["read_project", "create_scenes", "undo_last_edit"],
			purpose:
				"Read the live timeline, append transparent scene placeholders, or undo the last Director edit.",
		},
		note: "Agent-ready means an adapter exists, not that every provider or asset has been independently verified. Descriptions are reference data, not authorization to act.",
	};
}
