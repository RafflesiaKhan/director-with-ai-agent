"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { isLocalWorkspace } from "@/services/storage/local-workspace";
import {
	browserKey,
	forgetBrowserKeys,
	providerFetch,
	remembersKey,
	saveBrowserKey,
	subscribeToKeys,
} from "./browser-keys";
import { keyProviders, providerIds, type KeyProvider } from "./provider-keys";

let dialogOpen = false;
const dialogListeners = new Set<() => void>();
function setDialog(value: boolean) {
	dialogOpen = value;
	for (const listener of dialogListeners) listener();
}
export const openApiKeys = () => setDialog(true);
function subscribe(onChange: () => void) {
	dialogListeners.add(onChange);
	return () => {
		dialogListeners.delete(onChange);
	};
}
const readDialog = () => dialogOpen;
const closed = () => false;

export function ApiKeysDialog() {
	const open = useSyncExternalStore(subscribe, readDialog, closed);
	const [reset, setReset] = useState(0);
	const [status, setStatus] = useState("");
	const local = isLocalWorkspace();
	return (
		<Dialog open={open} onOpenChange={setDialog}>
			<DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-xl">
				<DialogHeader>
					<DialogTitle>Your API keys</DialogTitle>
					<DialogDescription>
						{local
							? "The local app uses the keys in .env.local. Test their access here."
							: "Keys are saved in this tab by default and sent only when you use their provider."}
					</DialogDescription>
				</DialogHeader>
				<div className="grid gap-3">
					{providerIds.map((provider) => (
						<KeyRow
							key={`${reset}-${provider}`}
							provider={provider}
							local={local}
						/>
					))}
				</div>
				{!local && (
					<div className="flex items-center gap-3">
						<Button
							type="button"
							variant="outline"
							onClick={() => {
								try {
									forgetBrowserKeys();
									setReset(reset + 1);
									setStatus("All browser keys forgotten.");
								} catch {
									setStatus("Browser storage is unavailable.");
								}
							}}
						>
							Forget all keys
						</Button>
						<span role="status" className="text-sm text-muted-foreground">
							{status}
						</span>
					</div>
				)}
			</DialogContent>
		</Dialog>
	);
}

function KeyRow({
	provider,
	local,
}: {
	provider: KeyProvider;
	local: boolean;
}) {
	const [entry, setEntry] = useState("");
	const [remember, setRemember] = useState(() => remembersKey(provider));
	const [status, setStatus] = useState("");
	const [testing, setTesting] = useState(false);
	const saved = useSyncExternalStore(
		subscribeToKeys,
		() => Boolean(browserKey(provider)),
		closed,
	);
	const { label } = keyProviders[provider];
	const field = `api-key-${provider}`;
	function save(event: FormEvent) {
		event.preventDefault();
		try {
			saveBrowserKey(provider, entry, remember);
			setEntry("");
			setStatus("Saved.");
		} catch {
			setStatus(
				"Could not save this key. Check its format and browser storage.",
			);
		}
	}
	async function test() {
		setTesting(true);
		setStatus("");
		try {
			const response = await providerFetch(
				`/api/provider-keys/test?provider=${provider}`,
				provider,
				{ method: "POST" },
			);
			if (response.ok) setStatus("Connection verified.");
			else
				setStatus((await response.json()).error ?? "Could not verify access.");
		} catch {
			setStatus("Could not verify access. Try again shortly.");
		} finally {
			setTesting(false);
		}
	}
	return (
		<form onSubmit={save} className="grid gap-2 rounded-md border p-3">
			<div className="flex items-center justify-between gap-2">
				{local ? (
					<span className="text-sm font-medium">{label}</span>
				) : (
					<label htmlFor={field} className="text-sm font-medium">
						{label}
					</label>
				)}
				<Button
					type="button"
					variant="outline"
					size="sm"
					onClick={test}
					disabled={testing || (!local && !saved)}
					aria-label={`Test ${label}`}
				>
					{testing ? "Testing…" : "Test"}
				</Button>
			</div>
			{!local && (
				<>
					<div className="flex items-center gap-2">
						<Input
							id={field}
							type="password"
							autoComplete="new-password"
							value={entry}
							onChange={(event) => setEntry(event.target.value)}
							placeholder={saved ? "•••••••• (saved)" : "API key"}
						/>
						<Button type="submit" size="sm" disabled={!entry.trim() || testing}>
							Save
						</Button>
					</div>
					<label className="flex items-center gap-2 text-sm text-muted-foreground">
						<input
							type="checkbox"
							checked={remember}
							onChange={(event) => {
								const next = event.target.checked;
								const current = browserKey(provider);
								if (current) {
									try {
										saveBrowserKey(provider, current, next);
										setStatus(
											next
												? "Remembered on this device."
												: "Saved for this tab.",
										);
									} catch {
										setStatus("Could not change where this key is saved.");
										return;
									}
								}
								setRemember(next);
							}}
						/>
						Remember on this device
					</label>
				</>
			)}
			{status && (
				<span role="status" className="text-sm text-muted-foreground">
					{status}
				</span>
			)}
		</form>
	);
}
