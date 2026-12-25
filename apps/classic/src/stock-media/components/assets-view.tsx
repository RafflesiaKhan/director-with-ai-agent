"use client";

import {
	MissingProvider,
	useBrowserProviderKey,
	useHostedTrial,
} from "@/settings/feature-availability";
import { openApiKeys } from "@/settings/api-keys-dialog";
import { isLocalWorkspace } from "@/services/storage/local-workspace";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { KeyRound, Play, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { useAddExtensionMedia } from "@/media/use-add-extension-media";
import { downloadStockFile, searchStockMedia, stockFileUrl } from "../client";
import {
	STOCK_PROVIDERS,
	stockProviderNeedsKey,
	type StockItem,
	type StockRequest,
	type StockResult,
} from "../types";

const emptyKeys = { pexels: "", pixabay: "" };
const keyName = (provider: string) => `opencut_stock_${provider}_key`;

export function StockMediaView() {
	const [criteria, setCriteria] = useState<Omit<StockRequest, "page">>({
		provider: "pexels",
		kind: "photo",
		query: "",
		orientation: "all",
	});
	const [keys, setKeys] = useState(emptyKeys);
	const [serverKeys, setServerKeys] = useState({
		pexels: false,
		pixabay: false,
	});
	const [checkingKeys, setCheckingKeys] = useState(true);
	const [draftKeys, setDraftKeys] = useState(emptyKeys);
	const [settings, setSettings] = useState(false);
	const [result, setResult] = useState<StockResult | null>(null);
	const [page, setPage] = useState(0);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [failedPage, setFailedPage] = useState(1);
	const [selected, setSelected] = useState<StockItem | null>(null);
	const [adding, setAdding] = useState(false);
	const requestVersion = useRef(0);
	const controller = useRef<AbortController | null>(null);
	const addFiles = useAddExtensionMedia();
	const hosted = useHostedTrial();
	const pexelsReady = useBrowserProviderKey("pexels");
	const pixabayReady = useBrowserProviderKey("pixabay");
	const provider = STOCK_PROVIDERS[criteria.provider];
	const orientationSupported = !(
		criteria.provider === "pixabay" && criteria.kind === "video"
	);
	const showBackgrounds =
		criteria.provider === "openverse" ||
		(criteria.provider === "pixabay" && Boolean(criteria.backgrounds));
	const hasKey = (name: StockRequest["provider"]) =>
		!stockProviderNeedsKey(name) ||
		(hosted
			? name === "pexels"
				? pexelsReady
				: pixabayReady
			: Boolean(keys[name] || serverKeys[name]));
	const sessionKey = (name: StockRequest["provider"]) =>
		!hosted && stockProviderNeedsKey(name) ? keys[name] : "";

	useEffect(() => {
		if (!isLocalWorkspace()) {
			setCheckingKeys(false);
			return;
		}
		let mounted = true;
		const saved = { ...emptyKeys };
		try {
			saved.pexels = sessionStorage.getItem(keyName("pexels")) ?? "";
			saved.pixabay = sessionStorage.getItem(keyName("pixabay")) ?? "";
			setKeys(saved);
			setDraftKeys(saved);
		} catch {
			setError(
				"Browser session storage is unavailable; local environment keys can still be used.",
			);
		}
		void fetch("/api/stock-media/search", { cache: "no-store" })
			.then(async (response) => {
				if (!response.ok) throw new Error("Key status unavailable");
				const data = await response.json();
				if (
					typeof data.pexels !== "boolean" ||
					typeof data.pixabay !== "boolean"
				)
					throw new Error("Invalid key status");
				if (!mounted) return;
				setServerKeys({ pexels: data.pexels, pixabay: data.pixabay });
				if (!saved.pexels && !data.pexels && (saved.pixabay || data.pixabay))
					setCriteria((current) => ({ ...current, provider: "pixabay" }));
			})
			.catch(() => {
				if (mounted)
					setError(
						"Could not check local keys. Reload to retry, or enter a browser-session key in Settings.",
					);
			})
			.finally(() => {
				if (mounted) setCheckingKeys(false);
			});
		return () => {
			mounted = false;
			controller.current?.abort();
		};
	}, []);

	function update(patch: Partial<typeof criteria>) {
		++requestVersion.current;
		controller.current?.abort();
		setBusy(false);
		setError("");
		setResult(null);
		setPage(0);
		setSelected(null);
		setCriteria((current) => ({ ...current, ...patch }));
	}
	async function search(nextPage = 1, input = criteria) {
		if (!hasKey(input.provider)) {
			if (hosted) openApiKeys();
			else setSettings(true);
			return;
		}
		controller.current?.abort();
		const activeController = new AbortController();
		controller.current = activeController;
		const version = ++requestVersion.current;
		setBusy(true);
		setFailedPage(nextPage);
		setError("");
		try {
			const request = {
				...input,
				page: nextPage,
				orientation:
					input.provider === "pixabay" && input.kind === "video"
						? ("all" as const)
						: input.orientation,
			};
			const response = await searchStockMedia(
				request,
				sessionKey(input.provider),
				activeController.signal,
			);
			if (version !== requestVersion.current) return;
			setResult((previous) => ({
				...response,
				items:
					nextPage === 1
						? response.items
						: [
								...new Map(
									[...(previous?.items ?? []), ...response.items].map(
										(item) => [
											`${item.provider}:${item.kind}:${item.id}`,
											item,
										],
									),
								).values(),
							],
			}));
			setPage(nextPage);
		} catch (cause) {
			if (
				version === requestVersion.current &&
				!activeController.signal.aborted
			)
				setError(
					cause instanceof Error ? cause.message : "Search failed. Try again.",
				);
		} finally {
			if (version === requestVersion.current) setBusy(false);
		}
	}
	function saveKeys(event: React.FormEvent) {
		event.preventDefault();
		try {
			const saved = {
				pexels: draftKeys.pexels.trim(),
				pixabay: draftKeys.pixabay.trim(),
			};
			for (const name of ["pexels", "pixabay"] as const)
				sessionStorage.setItem(keyName(name), saved[name]);
			++requestVersion.current;
			controller.current?.abort();
			setBusy(false);
			setResult(null);
			setPage(0);
			setError("");
			setKeys(saved);
			setSettings(false);
			toast.success("Stock media settings saved for this session");
		} catch {
			setError("Could not save keys in this browser session.");
		}
	}
	async function addSelected() {
		if (!selected) return;
		const item = selected;
		const source = STOCK_PROVIDERS[item.provider];
		setAdding(true);
		try {
			await addFiles(async () => [await downloadStockFile(item)], {
				provider: source.name,
				assetId: item.id,
				url: item.sourceUrl,
				license:
					item.license ??
					(source.name === "Pexels"
						? "Pexels License"
						: "Pixabay Content License"),
				licenseUrl: item.licenseUrl ?? source.licenseUrl,
				creator: item.creator,
			});
			toast.success(`${source.name} ${item.kind} added to the timeline`);
			setSelected(null);
		} catch (cause) {
			toast.error(
				cause instanceof Error ? cause.message : "Could not add this media.",
			);
		} finally {
			setAdding(false);
		}
	}

	return (
		<div className="flex h-full min-h-0 flex-col">
			<header className="flex h-11 shrink-0 items-center justify-between px-3">
				<h2 className="text-sm font-semibold">Stock Media</h2>
				<Button
					variant="ghost"
					size="icon"
					className="size-7"
					aria-label="Stock media settings"
					onClick={() =>
						hosted ? openApiKeys() : setSettings((open) => !open)
					}
				>
					<KeyRound className="size-4" />
				</Button>
			</header>
			<div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
				{!hosted && checkingKeys && (
					<p className="mb-3 text-xs text-muted-foreground" role="status">
						Checking local API keys…
					</p>
				)}
				{stockProviderNeedsKey(criteria.provider) &&
					serverKeys[criteria.provider] && (
						<p className="mb-3 text-xs text-muted-foreground" role="status">
							{provider.name} is configured in .env.local.
						</p>
					)}
				{hosted &&
					stockProviderNeedsKey(criteria.provider) &&
					!hasKey(criteria.provider) && (
						<MissingProvider provider={criteria.provider} />
					)}
				{!hosted &&
					(settings || (!checkingKeys && !hasKey(criteria.provider))) && (
						<form
							onSubmit={saveKeys}
							className="mb-4 space-y-3 rounded-xl border p-3"
						>
							<h3 className="text-sm font-semibold">
								Connect your stock libraries
							</h3>
							<p className="text-xs text-muted-foreground">
								Local environment keys are used automatically and stay on the
								server. Missing keys can be entered for this browser session.
							</p>
							{(["pexels", "pixabay"] as const).map((name) => (
								<div key={name} className="space-y-1">
									<label
										htmlFor={`stock-key-${name}`}
										className="text-xs font-medium"
									>
										{STOCK_PROVIDERS[name].name} API key
									</label>
									<Input
										id={`stock-key-${name}`}
										type="password"
										autoComplete="off"
										value={
											serverKeys[name] ? "configured-locally" : draftKeys[name]
										}
										readOnly={serverKeys[name]}
										aria-describedby={`stock-key-status-${name}`}
										onChange={(event) =>
											setDraftKeys((current) => ({
												...current,
												[name]: event.target.value,
											}))
										}
									/>
									<p
										id={`stock-key-status-${name}`}
										className="text-xs text-muted-foreground"
									>
										{serverKeys[name]
											? "Configured in .env.local; key stays on the server."
											: "Enter a key for this browser session."}
									</p>
									{name === "pexels" && (
										<p className="text-xs text-muted-foreground">
											New Pexels API key issuance is currently paused. Use an
											existing key or choose Pixabay.
										</p>
									)}
									<a
										href={STOCK_PROVIDERS[name].keyUrl}
										target="_blank"
										rel="noreferrer"
										className="text-xs text-primary underline"
									>
										{name === "pexels"
											? "Pexels API access status"
											: "Get a free Pixabay key"}
									</a>
								</div>
							))}
							<Button type="submit" size="sm" className="w-full">
								Save keys
							</Button>
						</form>
					)}
				<form
					onSubmit={(event) => {
						event.preventDefault();
						void search();
					}}
					className="space-y-2"
				>
					<div className="relative">
						<Input
							aria-label="Search stock media"
							placeholder="Search photos and videos"
							maxLength={100}
							value={criteria.query}
							onChange={(event) => update({ query: event.target.value })}
							className="h-10 rounded-xl bg-background pl-10"
							containerClassName="w-full"
						/>
						<Button
							type="submit"
							variant="ghost"
							size="icon"
							className="absolute left-1 top-1 size-8"
							aria-label="Search stock media now"
							disabled={busy || checkingKeys || !hasKey(criteria.provider)}
						>
							{busy ? (
								<Spinner className="size-4" />
							) : (
								<Search className="size-4" />
							)}
						</Button>
					</div>
					<div className="grid grid-cols-2 gap-2">
						<label className="space-y-1 text-xs">
							Source
							<select
								aria-label="Stock source"
								value={criteria.provider}
								onChange={(event) =>
									update({
										provider: event.target.value as StockRequest["provider"],
										...(event.target.value === "openverse"
											? { kind: "photo" as const }
											: {}),
									})
								}
								className="h-8 w-full rounded-md border bg-background px-2 text-sm"
							>
								<option value="pexels">Pexels</option>
								<option value="pixabay">Pixabay</option>
								<option value="openverse">Openverse (free, no key)</option>
							</select>
						</label>
						<label className="space-y-1 text-xs">
							Orientation
							<select
								aria-label="Stock orientation"
								value={orientationSupported ? criteria.orientation : "all"}
								disabled={!orientationSupported}
								title={
									orientationSupported
										? undefined
										: "Pixabay video search does not support orientation. Use Pexels for this filter."
								}
								onChange={(event) =>
									update({
										orientation: event.target
											.value as StockRequest["orientation"],
									})
								}
								className="h-8 w-full rounded-md border bg-background px-2 text-sm"
							>
								<option value="all">Any</option>
								<option value="landscape">Landscape</option>
								<option value="portrait">Portrait</option>
							</select>
						</label>
					</div>
					<fieldset className="flex gap-1 rounded-lg bg-muted/40 p-1">
						<legend className="sr-only">Media type</legend>
						{(["photo", "video"] as const).map((kind) => (
							<Button
								key={kind}
								type="button"
								variant={criteria.kind === kind ? "secondary" : "ghost"}
								size="sm"
								className="h-8 flex-1"
								aria-pressed={criteria.kind === kind}
								disabled={kind === "video" && criteria.provider === "openverse"}
								title={
									kind === "video" && criteria.provider === "openverse"
										? "Openverse has photos only. Use Pexels or Pixabay for videos."
										: undefined
								}
								onClick={() => update({ kind })}
							>
								{kind === "photo" ? "Photos" : "Videos"}
							</Button>
						))}
					</fieldset>
					{!orientationSupported && (
						<p className="sr-only">
							Use Pexels to filter videos by orientation.
						</p>
					)}
					{criteria.provider === "pixabay" && (
						<Button
							type="button"
							variant={criteria.backgrounds ? "secondary" : "outline"}
							size="sm"
							className="h-8 w-full rounded-full"
							aria-pressed={Boolean(criteria.backgrounds)}
							onClick={() => {
								const next = {
									...criteria,
									backgrounds: !criteria.backgrounds,
								};
								update({ backgrounds: next.backgrounds });
								if (next.backgrounds) void search(1, next);
							}}
						>
							{criteria.backgrounds ? "Backgrounds only ✓" : "Backgrounds only"}
						</Button>
					)}
				</form>

				<a
					href={provider.url}
					target="_blank"
					rel="noreferrer"
					className="mt-2 block text-xs text-primary underline"
				>
					Media provided by {provider.name}
				</a>
				{error && (
					<div
						role="alert"
						className="mt-3 space-y-2 rounded-lg border p-3 text-sm"
					>
						<p>{error}</p>
						<Button
							variant="outline"
							size="sm"
							onClick={() => {
								void search(failedPage);
							}}
						>
							Try again
						</Button>
					</div>
				)}
				{!result && !busy && !error && hasKey(criteria.provider) && (
					<section className="mt-5 space-y-3">
						<h3 className="text-sm font-semibold">
							{showBackgrounds ? "Explore backgrounds" : "Explore stock media"}
						</h3>
						<div className="flex flex-wrap gap-2">
							{(showBackgrounds
								? ["Gradient", "Texture", "Abstract", "Paper", "Bokeh", "Sky"]
								: ["Nature", "Technology", "City", "Business"]
							).map((query) => (
								<Button
									key={query}
									variant="outline"
									size="sm"
									className="rounded-full"
									onClick={() => {
										update({ query });
										void search(1, { ...criteria, query });
									}}
								>
									{query}
								</Button>
							))}
						</div>
						<p className="text-xs text-muted-foreground">
							Preview a result, then add it at the playhead.
						</p>
					</section>
				)}
				{result && (
					<section className="mt-4 space-y-3" aria-label="Stock results">
						<p role="status" className="text-xs text-muted-foreground">
							{result.items.length} of {result.total.toLocaleString()} results
						</p>
						{!result.items.length && (
							<p className="text-sm text-muted-foreground">
								No importable results. Try a different keyword.
							</p>
						)}
						<div className="grid grid-cols-2 gap-2">
							{result.items.map((item) => (
								<article
									key={`${item.provider}:${item.kind}:${item.id}`}
									className="min-w-0 space-y-1"
								>
									<button
										type="button"
										className="group relative aspect-[4/3] w-full overflow-hidden rounded-lg bg-muted focus-visible:outline-2 focus-visible:outline-primary"
										aria-label={`Preview ${item.title}`}
										onClick={() => setSelected(item)}
									>
										<Image
											src={item.previewUrl}
											alt={item.title}
											fill
											sizes="200px"
											unoptimized
											className="object-cover transition-transform group-hover:scale-105 motion-reduce:transition-none"
										/>
										{item.kind === "video" && (
											<span className="absolute bottom-1 right-1 flex items-center gap-1 rounded bg-black/70 px-1.5 py-0.5 text-xs text-white">
												<Play className="size-3" />
												{Math.round(item.duration ?? 0)}s
											</span>
										)}
									</button>
									<a
										href={item.sourceUrl}
										target="_blank"
										rel="noreferrer"
										title={`View ${item.creator} on ${provider.name}`}
										className="block truncate text-xs text-muted-foreground underline"
									>
										By {item.creator}
									</a>
								</article>
							))}
						</div>
						{result.hasMore && (
							<Button
								variant="outline"
								className="w-full"
								disabled={busy}
								onClick={() => {
									void search(page + 1);
								}}
							>
								{busy ? "Loading…" : "Load more"}
							</Button>
						)}
					</section>
				)}
			</div>
			<Dialog
				open={selected !== null}
				onOpenChange={(open) => {
					if (!open) setSelected(null);
				}}
			>
				<DialogContent className="sm:max-w-2xl">
					<DialogHeader>
						<DialogTitle className="pr-6">{selected?.title}</DialogTitle>
						<DialogDescription>
							{selected
								? `By ${selected.creator} on ${STOCK_PROVIDERS[selected.provider].name}`
								: "Stock media preview"}
						</DialogDescription>
					</DialogHeader>
					{selected && (
						<>
							{selected.kind === "photo" ? (
								<div className="relative h-72 rounded-lg bg-muted">
									<Image
										src={stockFileUrl(selected.downloadUrl)}
										alt={selected.title}
										fill
										unoptimized
										className="object-contain"
									/>
								</div>
							) : (
								<video
									key={selected.downloadUrl}
									controls
									preload="metadata"
									poster={selected.previewUrl}
									src={stockFileUrl(selected.downloadUrl)}
									className="max-h-80 w-full rounded-lg"
								>
									<track kind="captions" />
								</video>
							)}
							<div className="flex flex-wrap items-center justify-between gap-2 text-xs">
								<a
									href={selected.sourceUrl}
									target="_blank"
									rel="noreferrer"
									className="text-primary underline"
								>
									View source & creator
								</a>
								<a
									href={
										selected.licenseUrl ??
										STOCK_PROVIDERS[selected.provider].licenseUrl
									}
									target="_blank"
									rel="noreferrer"
									className="text-primary underline"
								>
									Content licence
								</a>
								{selected.kind === "video" && (
									<span>
										{selected.width} × {selected.height}
									</span>
								)}
							</div>
							<Button
								disabled={adding}
								onClick={() => {
									void addSelected();
								}}
							>
								{adding ? (
									<>
										<Spinner className="size-4" /> Importing…
									</>
								) : (
									"Add to timeline"
								)}
							</Button>
						</>
					)}
				</DialogContent>
			</Dialog>
		</div>
	);
}
