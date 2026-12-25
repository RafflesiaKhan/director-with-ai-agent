"use client";

import { PanelView } from "@/components/editor/panels/assets/views/base-panel";
import { SeriesContext } from "./series-context";
import { DraftReview } from "./draft-review";

export function ProductionView({
	onRequest,
}: {
	onRequest: (message: string) => void;
}) {
	return (
		<PanelView
			title="Production draft"
			aria-label="Production draft"
			contentClassName="flex flex-col gap-3 pb-3"
		>
			<SeriesContext />
			<DraftReview onRequest={onRequest} />
		</PanelView>
	);
}
