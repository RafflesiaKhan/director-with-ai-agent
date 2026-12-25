"use client";

import { useSyncExternalStore } from "react";
import { isLocalWorkspace } from "@/services/storage/local-workspace";
import { openApiKeys } from "./api-keys-dialog";
import { browserKey, subscribeToKeys } from "./browser-keys";
import {
	hostedUnavailable,
	keyProviders,
	validKey,
	type KeyProvider,
} from "./provider-keys";

const subscribe = () => () => {};
const initial = () => false;

export function useHostedTrial() {
	return useSyncExternalStore(subscribe, () => !isLocalWorkspace(), initial);
}

export function useBrowserProviderKey(provider: KeyProvider) {
	return useSyncExternalStore(
		subscribeToKeys,
		() => {
			const key = browserKey(provider);
			return validKey(key) ? key : "";
		},
		() => "",
	);
}

export function MissingProvider({ provider }: { provider: KeyProvider }) {
	return (
		<p className="text-sm text-muted-foreground" role="status">
			Needs your {keyProviders[provider].label} key.{" "}
			<button
				type="button"
				className="text-foreground underline underline-offset-2"
				onClick={openApiKeys}
			>
				Your API keys
			</button>
		</p>
	);
}

export function HostedNotice({ feature }: { feature: string }) {
	return (
		<p className="text-sm text-muted-foreground" role="status">
			{feature}. {hostedUnavailable}.
		</p>
	);
}
