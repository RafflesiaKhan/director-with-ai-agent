"use client";

import { useEffect, useState } from "react";
import { isLocalWorkspace } from "@/services/storage/local-workspace";
import { usageProviders, type UsageSummary, type Warning } from "./usage";

export function warningText(warning: Warning) {
	const name =
		warning.scope === "total"
			? "This month's budget"
			: `The ${usageProviders[warning.scope]} cap`;
	const percent = Math.round(warning.share * 100);
	return warning.level === "over"
		? `${name} is used up (${percent}%). Calls still run; check before spending more.`
		: `${name} is ${percent}% used.`;
}

export function BudgetWarnings({ warnings }: { warnings: Warning[] }) {
	if (!warnings.length) return null;
	return (
		<div
			role="status"
			className="grid gap-1 rounded-md border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-sm"
		>
			{warnings.map((warning) => (
				<span key={warning.scope}>{warningText(warning)}</span>
			))}
		</div>
	);
}

/** The Director's banner: this month's budget warnings, read once when the panel opens. */
export function DirectorBudgetBanner() {
	const [warnings, setWarnings] = useState<Warning[]>([]);
	useEffect(() => {
		if (!isLocalWorkspace()) return;
		const controller = new AbortController();
		fetch("/api/usage", { signal: controller.signal })
			.then((response) => (response.ok ? response.json() : null))
			.then((body: { summary?: UsageSummary } | null) =>
				setWarnings(body?.summary?.warnings ?? []),
			)
			.catch(() => {});
		return () => controller.abort();
	}, []);
	return <BudgetWarnings warnings={warnings} />;
}
