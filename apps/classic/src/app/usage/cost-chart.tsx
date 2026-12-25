"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
	type UsageEntry,
	type UsageProvider,
	usageProviders,
} from "@/usage/usage";

/**
 * One fixed colour per provider, so a filter never repaints the others. The order is the
 * reference categorical palette's (checked for colour-blind separation between neighbours),
 * and bars stack in the same order. Dark mode uses the palette's dark steps.
 */
export const providerColors: Record<UsageProvider, string> = {
	anthropic: "bg-[#257de0] dark:bg-[#338ced]",
	elevenlabs: "bg-[#f47230] dark:bg-[#e76624]",
	gemini: "bg-[#00b894] dark:bg-[#00a888]",
	openart: "bg-[#f2a600] dark:bg-[#d28e05]",
	kimi: "bg-[#ee7fac] dark:bg-[#e24d8b]",
	deepseek: "bg-[#4d6bfe] dark:bg-[#7b8ffe]",
	openai: "bg-[#008a17] dark:bg-[#0aac23]",
	xai: "bg-[#6a4ce2] dark:bg-[#9887ef]",
};
export const providerOrder = Object.keys(providerColors) as UsageProvider[];

const niceMax = (value: number) => {
	if (value <= 0) return 1;
	const power = 10 ** Math.floor(Math.log10(value));
	return (
		[1, 2, 2.5, 5, 10]
			.map((step) => step * power)
			.find((top) => top >= value) ?? 10 * power
	);
};

/** Estimated cost per day (or month), stacked by provider, with a table view. */
export function CostChart({
	entries,
	buckets,
	bucketOf,
	label,
	every,
	usd,
}: {
	entries: UsageEntry[];
	buckets: string[];
	bucketOf: (at: string) => string;
	label: (key: string, long?: boolean) => string;
	every: number;
	usd: (value: number) => string;
}) {
	const [view, setView] = useState<"chart" | "table">("chart");
	const [hover, setHover] = useState<string | null>(null);
	const rows = buckets.map((key) => ({
		key,
		cost: {} as Partial<Record<UsageProvider, number>>,
		total: 0,
		calls: 0,
	}));
	const byKey = new Map(rows.map((row) => [row.key, row]));
	for (const entry of entries) {
		const row = byKey.get(bucketOf(entry.at));
		if (!row) continue;
		row.calls += 1;
		if (entry.costUsd === null) continue;
		row.cost[entry.provider] = (row.cost[entry.provider] ?? 0) + entry.costUsd;
		row.total += entry.costUsd;
	}
	const used = providerOrder.filter((provider) =>
		rows.some((row) => row.cost[provider]),
	);
	const top = niceMax(Math.max(0, ...rows.map((row) => row.total)));
	const ticks = [1, 0.75, 0.5, 0.25, 0].map((share) => share * top);
	const total = rows.reduce((sum, row) => sum + row.total, 0);

	return (
		<Card>
			<CardHeader className="flex flex-row items-start justify-between gap-3">
				<div className="grid gap-1">
					<CardTitle>Cost over time</CardTitle>
					<p className="text-sm text-muted-foreground">
						Estimated USD from the ledger, stacked by provider
					</p>
				</div>
				<fieldset className="flex rounded-md border p-0.5">
					{(["chart", "table"] as const).map((option) => (
						<Button
							key={option}
							type="button"
							size="sm"
							variant={view === option ? "secondary" : "ghost"}
							aria-pressed={view === option}
							onClick={() => setView(option)}
						>
							{option === "chart" ? "Chart" : "Table"}
						</Button>
					))}
				</fieldset>
			</CardHeader>
			<CardContent className="grid gap-4">
				{view === "chart" ? (
					<>
						<div
							className="relative ml-14 h-64"
							role="img"
							aria-label={`Estimated cost ${usd(total)}, by provider: ${used
								.map(
									(provider) =>
										`${usageProviders[provider]} ${usd(
											rows.reduce(
												(sum, row) => sum + (row.cost[provider] ?? 0),
												0,
											),
										)}`,
								)
								.join(", ")}`}
						>
							{ticks.map((tick) => (
								<div
									key={tick}
									className="absolute inset-x-0 border-t border-border/60"
									style={{ bottom: `${(tick / top) * 100}%` }}
								>
									<span className="absolute -left-14 -translate-y-1/2 w-12 text-right text-xs tabular-nums text-muted-foreground">
										{total ? usd(tick) : ""}
									</span>
								</div>
							))}
							<div className="absolute inset-0 flex">
								{rows.map((row, index) => (
									// biome-ignore lint/a11y/noStaticElementInteractions: hover detail; the table view carries the same numbers
									<div
										key={row.key}
										className={`relative flex h-full flex-1 items-end justify-center ${hover === row.key ? "bg-muted/40" : ""}`}
										onMouseEnter={() => setHover(row.key)}
										onMouseLeave={() => setHover(null)}
									>
										{row.total > 0 && (
											<div
												className="flex w-3/5 max-w-7 flex-col-reverse gap-[2px] overflow-hidden rounded-t-[4px]"
												style={{ height: `${(row.total / top) * 100}%` }}
											>
												{used
													.filter((provider) => row.cost[provider])
													.map((provider) => (
														<div
															key={provider}
															className={`min-h-px ${providerColors[provider]}`}
															style={{ flex: `${row.cost[provider]} 1 0px` }}
														/>
													))}
											</div>
										)}
										{hover === row.key && (row.calls > 0 || row.total > 0) && (
											<div
												className={`pointer-events-none absolute top-0 z-10 grid min-w-44 gap-1 rounded-md border bg-popover p-2 text-xs whitespace-nowrap text-popover-foreground shadow-md ${index < rows.length / 2 ? "left-0" : "right-0"}`}
											>
												<span className="font-medium">
													{label(row.key, true)}
												</span>
												{used
													.filter((provider) => row.cost[provider])
													.map((provider) => (
														<span
															key={provider}
															className="flex items-center gap-1.5"
														>
															<span
																className={`size-2 rounded-sm ${providerColors[provider]}`}
															/>
															{usageProviders[provider]}
															<span className="ml-auto pl-3 tabular-nums">
																{usd(row.cost[provider] ?? 0)}
															</span>
														</span>
													))}
												<span className="flex border-t pt-1 font-medium">
													Total · {row.calls} calls
													<span className="ml-auto pl-3 tabular-nums">
														{usd(row.total)}
													</span>
												</span>
											</div>
										)}
									</div>
								))}
							</div>
							{!total && (
								<p className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">
									No priced calls in this period.
								</p>
							)}
						</div>
						<div className="ml-14 flex">
							{rows.map((row, index) => (
								<span
									key={row.key}
									className="flex-1 text-center text-xs whitespace-nowrap text-muted-foreground"
								>
									{index % every === 0 ? label(row.key) : ""}
								</span>
							))}
						</div>
					</>
				) : rows.some((row) => row.calls) ? (
					<div className="overflow-x-auto">
						<table className="w-full text-sm">
							<thead className="text-left text-muted-foreground">
								<tr>
									<th className="py-1 pr-2 font-normal">When</th>
									{used.map((provider) => (
										<th
											key={provider}
											className="py-1 pr-2 text-right font-normal"
										>
											{usageProviders[provider]}
										</th>
									))}
									<th className="py-1 pr-2 text-right font-normal">Calls</th>
									<th className="py-1 text-right font-normal">Total</th>
								</tr>
							</thead>
							<tbody>
								{rows
									.filter((row) => row.calls)
									.map((row) => (
										<tr key={row.key} className="border-t">
											<td className="py-1 pr-2">{label(row.key, true)}</td>
											{used.map((provider) => (
												<td
													key={provider}
													className="py-1 pr-2 text-right tabular-nums"
												>
													{row.cost[provider] ? usd(row.cost[provider]) : "–"}
												</td>
											))}
											<td className="py-1 pr-2 text-right tabular-nums">
												{row.calls}
											</td>
											<td className="py-1 text-right tabular-nums">
												{usd(row.total)}
											</td>
										</tr>
									))}
							</tbody>
						</table>
					</div>
				) : (
					<p className="text-sm text-muted-foreground">
						No calls in this period.
					</p>
				)}
				{used.length > 0 && (
					<div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
						{used.map((provider) => (
							<span key={provider} className="flex items-center gap-1.5">
								<span
									className={`size-3 rounded-sm ${providerColors[provider]}`}
								/>
								{usageProviders[provider]}
								<span className="tabular-nums text-muted-foreground">
									{usd(
										rows.reduce(
											(sum, row) => sum + (row.cost[provider] ?? 0),
											0,
										),
									)}
								</span>
							</span>
						))}
					</div>
				)}
			</CardContent>
		</Card>
	);
}
