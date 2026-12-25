"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useEditor } from "@/editor/use-editor";
import type { MediaTime } from "@/wasm";
import { libraryFileUrl, libraryPosterUrl } from "../catalogue";
import { OVERLAY_SECONDS, PAGE_TEXT_MAX } from "../page-request";
import type { PageChoices } from "../place";
import type { LibraryPage } from "../types";

/** Only what differs from the page's own words or colours, so unchanged pages share a clip. */
function changed<T extends Record<string, string>>(values: T, original: T) {
	return Object.fromEntries(
		Object.entries(values).filter(([key, value]) => value !== original[key]),
	);
}

export function LibraryPageDialog({
	page,
	where,
	startTimes,
	onClose,
	onAdded,
}: {
	page: LibraryPage;
	where?: string;
	startTimes?: (seconds: number) => MediaTime[];
	onClose: () => void;
	onAdded?: () => void;
}) {
	const editor = useEditor();
	const ownTexts = Object.fromEntries(
		page.texts.map(({ at, text }) => [at, text]),
	);
	const ownColors = Object.fromEntries(
		page.colors.map(({ css, color }) => [css, color.toLowerCase()]),
	);
	const [texts, setTexts] = useState(ownTexts);
	const [colors, setColors] = useState(ownColors);
	const [seconds, setSeconds] = useState(page.seconds);
	const [busySince, setBusySince] = useState<number | null>(null);
	const [elapsed, setElapsed] = useState(0);
	const [error, setError] = useState<string | null>(null);
	const running = useRef<AbortController | null>(null);

	useEffect(() => {
		if (busySince === null) return;
		const timer = window.setInterval(
			() => setElapsed(Math.floor((Date.now() - busySince) / 1000)),
			500,
		);
		return () => window.clearInterval(timer);
	}, [busySince]);
	useEffect(() => () => running.current?.abort(), []);

	const stop = () => {
		running.current?.abort();
		running.current = null;
		setBusySince(null);
	};
	const add = async () => {
		const controller = new AbortController();
		running.current = controller;
		setError(null);
		setElapsed(0);
		setBusySince(Date.now());
		const choices: PageChoices = {
			texts: changed(texts, ownTexts),
			colors: changed(colors, ownColors),
			seconds,
		};
		try {
			const { addLibraryPage } = await import("../place");
			const { clipIds, skipped } = await addLibraryPage(editor, {
				page,
				choices,
				startTimes: startTimes?.(seconds) ?? [editor.playback.getCurrentTime()],
				signal: controller.signal,
			});
			toast.success(
				`${page.name} added${clipIds.length > 1 ? ` in ${clipIds.length} places` : ""}${
					skipped ? ` · ${skipped} too close together were skipped` : ""
				}. Undo removes it.`,
			);
			onAdded?.();
			onClose();
		} catch (cause) {
			if (controller.signal.aborted) return;
			setError(
				cause instanceof Error ? cause.message : "Could not add this item.",
			);
		} finally {
			if (running.current === controller) stop();
		}
	};
	const busy = busySince !== null;
	const missing = page.texts.some(({ at }) => !texts[at]?.trim());

	return (
		<Dialog open onOpenChange={(value) => !value && onClose()}>
			<DialogContent className="max-w-lg">
				<DialogHeader>
					<DialogTitle>{page.name}</DialogTitle>
					<DialogDescription>{page.about}</DialogDescription>
				</DialogHeader>
				<div className="flex max-h-[65vh] flex-col gap-4 overflow-y-auto px-6 pb-6">
					<video
						className="aspect-video w-full rounded-lg border bg-black"
						src={libraryFileUrl(page.preview)}
						poster={libraryPosterUrl(page.id)}
						autoPlay
						loop
						muted
						playsInline
						aria-label={`${page.name} preview`}
					/>
					{page.texts.map(({ name, at }) => (
						// biome-ignore lint/a11y/noLabelWithoutControl: the input is inside
						<label key={at} className="flex flex-col gap-1 text-sm">
							{name}
							<Input
								value={texts[at]}
								maxLength={PAGE_TEXT_MAX}
								disabled={busy}
								onChange={({ currentTarget: { value } }) =>
									setTexts((current) => ({ ...current, [at]: value }))
								}
							/>
						</label>
					))}
					{page.colors.length > 0 && (
						<div className="flex flex-wrap gap-4">
							{page.colors.map(({ name, css }) => (
								<label key={css} className="flex items-center gap-2 text-sm">
									{name}
									<input
										type="color"
										value={colors[css]}
										disabled={busy}
										className="h-8 w-10 cursor-pointer rounded border bg-background"
										onChange={({ currentTarget: { value } }) =>
											setColors((current) => ({ ...current, [css]: value }))
										}
									/>
								</label>
							))}
						</div>
					)}
					{page.kind === "overlay" && page.seconds >= OVERLAY_SECONDS[0] && (
						<fieldset
							className="relative flex items-center gap-1"
							disabled={busy}
						>
							<legend className="sr-only">Length</legend>
							<span className="mr-1 text-sm">Length</span>
							{OVERLAY_SECONDS.map((value) => (
								<Button
									key={value}
									type="button"
									size="sm"
									variant={seconds === value ? "secondary" : "outline"}
									className="h-7 rounded-full px-2.5 text-xs"
									aria-pressed={seconds === value}
									onClick={() => setSeconds(value)}
								>
									{value} s
								</Button>
							))}
						</fieldset>
					)}
					{error && (
						<p role="alert" className="text-destructive text-sm">
							{error}
						</p>
					)}
					<p className="text-xs text-muted-foreground" role="status">
						{busy
							? `Making the clip… ${elapsed} s`
							: `${where ?? "Added at the playhead."} ${seconds} s, see-through. Making a clip takes 5 to 30 seconds the first time; after that it is ready at once.${
									page.texts.length || page.colors.length
										? " The preview above keeps the original words and colours."
										: ""
								}`}
					</p>
					<div className="flex gap-2">
						<Button
							className="flex-1"
							disabled={busy || missing}
							onClick={() => void add()}
						>
							{busy && <Spinner className="mr-2 size-4" />}
							Add to timeline
						</Button>
						{busy && (
							<Button variant="outline" onClick={stop}>
								Cancel
							</Button>
						)}
					</div>
				</div>
			</DialogContent>
		</Dialog>
	);
}
