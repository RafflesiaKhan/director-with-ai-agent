"use client";

import { useParams } from "next/navigation";
import {
	ResizablePanelGroup,
	ResizablePanel,
	ResizableHandle,
} from "@/components/ui/resizable";
import { AssetsPanel } from "@/components/editor/panels/assets";
import { PropertiesPanel } from "@/components/editor/panels/properties";
import { Timeline } from "@/timeline/components";
import { PreviewPanel } from "@/preview/components";
import { DirectorPanel } from "@/director/director-panel";
import { EditorHeader } from "@/components/editor/editor-header";
import { EditorProvider } from "@/components/providers/editor-provider";
import { Onboarding } from "@/components/editor/onboarding";
import { MigrationDialog } from "@/project/components/migration-dialog";
import { usePanelStore } from "@/editor/panel-store";
import { usePasteMedia } from "@/media/use-paste-media";
import { MobileGate } from "@/components/editor/mobile-gate";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useEditor } from "@/editor/use-editor";
import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/components/ui/button";
import { ChangelogNotification } from "@/changelog/components/changelog-notification";
import {
	createPreviewOverlayControl,
	isPreviewOverlayVisible,
	mergePreviewOverlaySources,
} from "@/preview/overlays";
import { usePreviewStore } from "@/preview/preview-store";
import { getGuidePreviewOverlaySource } from "@/guides";
import {
	bookmarkNotesPreviewOverlay,
	getBookmarkPreviewOverlaySource,
} from "@/timeline/bookmarks/index";

type Assistant = "director" | "editor";

export default function Editor() {
	const params = useParams();
	const projectId = params.project_id as string;
	const [assistant, setAssistant] = useState<Assistant | null>(null);
	useEffect(() => {
		if (new URLSearchParams(window.location.search).has("openart")) {
			setAssistant("director");
		}
	}, []);

	return (
		<MobileGate>
			<EditorProvider projectId={projectId}>
				<div className="bg-background flex h-screen w-screen flex-col overflow-hidden text-[0.9rem]">
					<DegradedRendererBanner />
					<EditorHeader
						assistant={assistant}
						onToggleAssistant={(role) =>
							setAssistant((open) => (open === role ? null : role))
						}
					/>
					<div className="min-h-0 min-w-0 flex-1">
						<EditorLayout
							projectId={projectId}
							assistant={assistant}
							closeAssistant={() => setAssistant(null)}
							openDirector={() => setAssistant("director")}
						/>
					</div>
					<Onboarding />
					<MigrationDialog />
					<ChangelogNotification />
				</div>
			</EditorProvider>
		</MobileGate>
	);
}

function DegradedRendererBanner() {
	const isDegraded = useEditor((e) => e.renderer.isDegraded);
	const [dismissed, setDismissed] = useState(false);
	if (!isDegraded || dismissed) return null;

	return (
		<div className="bg-accent border-b border-border h-9 flex items-center justify-center gap-2 text-xs text-muted-foreground">
			<span>For the best experience, open OpenCut in Chrome.</span>
			<Button
				variant="text"
				size="icon"
				className="p-0 w-auto [&_svg]:size-3.5"
				onClick={() => setDismissed(true)}
				aria-label="Dismiss"
			>
				<HugeiconsIcon icon={Cancel01Icon} />
			</Button>
		</div>
	);
}

function EditorLayout({
	projectId,
	assistant,
	closeAssistant,
	openDirector,
}: {
	projectId: string;
	assistant: Assistant | null;
	closeAssistant: () => void;
	openDirector: () => void;
}) {
	const [composerRequest, setComposerRequest] = useState<{
		id: number;
		projectId: string;
		message: string;
	}>();
	const requestDirector = (message: string) => {
		setComposerRequest((previous) => ({
			id: (previous?.id ?? 0) + 1,
			projectId,
			message,
		}));
		openDirector();
	};
	// Only one assistant runs at a time: they share the editor tools' turn state.
	const [busy, setBusy] = useState<Assistant | null>(null);
	const directorBusy = useCallback(
		(running: boolean) =>
			setBusy((current) =>
				running ? "director" : current === "director" ? null : current,
			),
		[],
	);
	const editorBusy = useCallback(
		(running: boolean) =>
			setBusy((current) =>
				running ? "editor" : current === "editor" ? null : current,
			),
		[],
	);
	usePasteMedia();
	const { panels, setPanel } = usePanelStore();
	const activeScene = useEditor((editor) =>
		editor.scenes.getActiveSceneOrNull(),
	);
	const currentTime = useEditor((editor) => editor.playback.getCurrentTime());
	const activeGuide = usePreviewStore((state) => state.activeGuide);
	const overlays = usePreviewStore((state) => state.overlays);
	const setOverlayVisibility = usePreviewStore(
		(state) => state.setOverlayVisibility,
	);
	const showBookmarkNotes = isPreviewOverlayVisible({
		overlay: bookmarkNotesPreviewOverlay,
		overlays,
	});

	const overlaySource = useMemo(
		() =>
			mergePreviewOverlaySources({
				sources: [
					getGuidePreviewOverlaySource({
						guideId: activeGuide,
					}),
					activeScene
						? getBookmarkPreviewOverlaySource({
								bookmarks: activeScene.bookmarks,
								time: currentTime,
								isVisible: showBookmarkNotes,
							})
						: {
								definitions: [bookmarkNotesPreviewOverlay],
								instances: [],
							},
				],
			}),
		[activeGuide, activeScene, currentTime, showBookmarkNotes],
	);

	const overlayControls = useMemo(
		() =>
			overlaySource.definitions.map((overlay) =>
				createPreviewOverlayControl({ overlay, overlays }),
			),
		[overlaySource.definitions, overlays],
	);

	return (
		<ResizablePanelGroup
			direction="vertical"
			className="size-full gap-2"
			onLayout={(sizes) => {
				setPanel("mainContent", sizes[0] ?? panels.mainContent);
				setPanel("timeline", sizes[1] ?? panels.timeline);
			}}
		>
			<ResizablePanel
				defaultSize={panels.mainContent}
				minSize={30}
				maxSize={85}
				className="min-h-0"
			>
				<ResizablePanelGroup
					direction="horizontal"
					className="size-full gap-2 px-3"
					onLayout={(sizes) => {
						setPanel("tools", sizes[0] ?? panels.tools);
						setPanel("preview", sizes[1] ?? panels.preview);
						setPanel("properties", sizes[2] ?? panels.properties);
					}}
				>
					<ResizablePanel
						defaultSize={panels.tools}
						minSize={15}
						maxSize={40}
						className="min-w-0"
					>
						<AssetsPanel
							projectId={projectId}
							onDirectorRequest={requestDirector}
						/>
					</ResizablePanel>

					<ResizableHandle withHandle />

					<ResizablePanel
						defaultSize={panels.preview}
						minSize={30}
						className="min-h-0 min-w-0 flex-1"
					>
						<PreviewPanel
							overlayControls={overlayControls}
							overlayInstances={overlaySource.instances}
							onOverlayVisibilityChange={setOverlayVisibility}
						/>
					</ResizablePanel>

					<ResizableHandle withHandle />

					<ResizablePanel
						defaultSize={panels.properties}
						minSize={15}
						maxSize={40}
						className="min-w-0"
					>
						{!assistant && <PropertiesPanel />}
						<div className="h-full" hidden={assistant !== "director"}>
							<DirectorPanel
								key={projectId}
								projectId={projectId}
								onClose={closeAssistant}
								composerRequest={composerRequest}
								onBusyChange={directorBusy}
								blockedBy={busy === "editor" ? "editor" : null}
							/>
						</div>
						<div className="h-full" hidden={assistant !== "editor"}>
							{/* biome-ignore lint/a11y/useValidAriaRole: the panel's agent role, not an ARIA role */}
							<DirectorPanel
								key={projectId}
								projectId={projectId}
								onClose={closeAssistant}
								role="editor"
								onBusyChange={editorBusy}
								blockedBy={busy === "director" ? "director" : null}
							/>
						</div>
					</ResizablePanel>
				</ResizablePanelGroup>
			</ResizablePanel>

			<ResizableHandle withHandle />

			<ResizablePanel
				defaultSize={panels.timeline}
				minSize={15}
				maxSize={70}
				className="min-h-0 px-3 pb-3"
			>
				<Timeline />
			</ResizablePanel>
		</ResizablePanelGroup>
	);
}
