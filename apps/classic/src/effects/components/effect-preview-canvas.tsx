"use client";

import { useEffect, useRef } from "react";
import { effectPreviewService } from "@/services/renderer/effect-preview";

export function EffectPreviewCanvas({
	effectType,
	filter,
}: {
	effectType: string;
	/** Which colour filter to show; leave out for the effect's own defaults. */
	filter?: string;
}) {
	const canvasRef = useRef<HTMLCanvasElement>(null);

	useEffect(() => {
		const render = () => {
			if (canvasRef.current) {
				effectPreviewService.renderPreview({
					effectType,
					params: filter ? { filter, strength: 100 } : {},
					targetCanvas: canvasRef.current,
				});
			}
		};

		render();
		return effectPreviewService.onPreviewImageReady({ callback: render });
	}, [effectType, filter]);

	return <canvas ref={canvasRef} className="size-full" />;
}
