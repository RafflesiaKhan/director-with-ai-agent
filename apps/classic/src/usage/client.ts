import { isLocalWorkspace } from "@/services/storage/local-workspace";
import type { UsageEntryInput } from "./usage";

/**
 * Records a call the browser made straight to a provider (the local app's image requests).
 * Fire and forget: a failed record never affects the generation.
 */
export function recordBrowserUsage(entry: UsageEntryInput) {
	if (!isLocalWorkspace()) return;
	fetch("/api/usage", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(entry),
	}).catch(() => {});
}
