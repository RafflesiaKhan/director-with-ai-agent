"use client";

import "./extension-panel.css";
import { ColoursView } from "@/colours/components/assets-view";
import { StockMediaView } from "@/stock-media/components/assets-view";

import { AIImageView } from "@/ai-image/components/assets-view";
import { ImageBatcherView } from "@/image-batcher/components/assets-view";
import { HyperframesView } from "@/hyperframes/components/assets-view";
import { ElevenLabsView } from "@/elevenlabs/components/assets-view";
import { YouTubeGetView } from "@/youtube-get/components/assets-view";
import { Separator } from "@/components/ui/separator";
import {
	type Tab,
	useAssetsPanelStore,
} from "@/components/editor/panels/assets/assets-panel-store";
import { ProductionView } from "@/director/production-view";
import { TabBar } from "./tabbar";
import { Captions } from "@/subtitles/components/assets-view";
import { MediaView } from "./views/assets";
import { SettingsView } from "./views/settings";
import { SoundsView } from "@/sounds/components/assets-view";
import { StickersView } from "@/stickers/components/assets-view";
import { TextView } from "@/text/components/assets-view";
import { TransitionsView } from "@/transitions/components/assets-view";
import { EffectsView } from "@/effects/components/assets-view";
import { VoiceView } from "@/ai-voice/components/assets-view";

const extensionViews = {
	"stock-media": StockMediaView,
	elevenlabs: ElevenLabsView,
	"ai-image": AIImageView,
	"image-batcher": ImageBatcherView,
	"youtube-get": YouTubeGetView,
	hyperframes: HyperframesView,
};

export function AssetsPanel({
	projectId,
	onDirectorRequest,
}: {
	projectId: string;
	onDirectorRequest: (message: string) => void;
}) {
	const { activeTab } = useAssetsPanelStore();

	const viewMap: Record<
		Exclude<Tab, keyof typeof extensionViews | "production">,
		React.ReactNode
	> = {
		media: <MediaView />,
		sounds: <SoundsView />,
		voice: <VoiceView />,
		text: <TextView />,
		stickers: <StickersView />,
		colours: <ColoursView />,
		effects: <EffectsView />,
		transitions: <TransitionsView />,
		captions: <Captions />,
		adjustment: (
			<div className="text-muted-foreground p-4">
				Adjustment view coming soon...
			</div>
		),
		settings: <SettingsView />,
	};

	return (
		<div className="panel bg-background flex h-full rounded-sm border overflow-hidden">
			<TabBar />
			<Separator orientation="vertical" />
			<div className="min-w-0 flex-1 overflow-hidden">
				{activeTab in viewMap && viewMap[activeTab as keyof typeof viewMap]}
				<div className="h-full" hidden={activeTab !== "production"}>
					<ProductionView key={projectId} onRequest={onDirectorRequest} />
				</div>
				{Object.entries(extensionViews).map(([tab, View]) => (
					<div className="h-full" hidden={activeTab !== tab} key={tab}>
						<View />
					</div>
				))}
			</div>
		</div>
	);
}
