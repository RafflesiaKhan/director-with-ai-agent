"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BasePage } from "@/app/base-page";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { HostedNotice, useHostedTrial } from "@/settings/feature-availability";
import type { Billing } from "@/usage/billing";
import { BudgetWarnings } from "@/usage/budget-warnings";
import {
	type Budget,
	bucketOf,
	emptyBudget,
	periodRange,
	shiftPeriod,
	summarizeUsage,
	type UsageEntry,
	type UsagePeriod,
	type UsageProvider,
	usageProviders,
	type UsageSummary,
} from "@/usage/usage";
import { CostChart, providerColors, providerOrder } from "./cost-chart";

type Report = {
	month: string;
	pricesChecked: string;
	mediaPricesChecked: string;
	budget: Budget;
	summary: UsageSummary;
	recent: UsageEntry[];
};
type BillingReport = Record<"openai" | "anthropic" | "openart", Billing>;

const usd = (value: number) =>
	value < 0.01 && value > 0 ? `$${value.toFixed(4)}` : `$${value.toFixed(2)}`;
const providerName = (key: string) =>
	usageProviders[key as UsageProvider] ?? key;
const units = (values: UsageEntry["units"]) =>
	[
		values.input !== undefined && `${values.input.toLocaleString()} in`,
		values.output !== undefined && `${values.output.toLocaleString()} out`,
		values.textOutput !== undefined &&
			`${values.textOutput.toLocaleString()} text out`,
		values.characters !== undefined &&
			`${values.characters.toLocaleString()} characters`,
		values.images !== undefined &&
			`${values.images} image${values.images === 1 ? "" : "s"}`,
		values.credits !== undefined && `${values.credits} credits`,
	]
		.filter(Boolean)
		.join(" · ");
const today = () => new Date().toISOString().slice(0, 10);
const utcDate = (key: string, options: Intl.DateTimeFormatOptions) =>
	new Date(
		`${key.length === 7 ? `${key}-01` : key}T00:00:00Z`,
	).toLocaleDateString(undefined, { ...options, timeZone: "UTC" });
function periodLabel(period: UsagePeriod, anchor: string) {
	if (period === "year") return anchor.slice(0, 4);
	if (period === "month")
		return utcDate(anchor, { month: "long", year: "numeric" });
	const { buckets } = periodRange("week", anchor);
	const short = { month: "short", day: "numeric" } as const;
	return `${utcDate(buckets[0], short)} – ${utcDate(buckets[6], { ...short, year: "numeric" })}`;
}
const periods: { id: UsagePeriod; label: string }[] = [
	{ id: "week", label: "Week" },
	{ id: "month", label: "Month" },
	{ id: "year", label: "Year" },
];

export default function UsagePage() {
	const hosted = useHostedTrial();
	const [period, setPeriod] = useState<UsagePeriod>("month");
	const [anchor, setAnchor] = useState(today);
	const [shown, setShown] = useState<UsageProvider[]>(providerOrder);
	const [report, setReport] = useState<Report | null>(null);
	const [entries, setEntries] = useState<UsageEntry[] | null>(null);
	const [billing, setBilling] = useState<BillingReport | null>(null);
	const [error, setError] = useState("");
	const range = useMemo(() => periodRange(period, anchor), [period, anchor]);

	// This month's ledger, budget and warnings: the budget is always monthly.
	const load = useCallback(async () => {
		const response = await fetch("/api/usage");
		const body = await response.json().catch(() => null);
		if (!response.ok)
			return setError(body?.error ?? "Usage could not be read.");
		setError("");
		setReport(body);
	}, []);
	useEffect(() => {
		if (!hosted) load();
	}, [hosted, load]);
	useEffect(() => {
		if (hosted) return;
		const controller = new AbortController();
		fetch(`/api/usage/entries?from=${range.from}&to=${range.to}`, {
			signal: controller.signal,
		})
			.then((response) => (response.ok ? response.json() : null))
			.then((body) => setEntries(body?.entries ?? []))
			.catch(() => {});
		return () => controller.abort();
	}, [hosted, range.from, range.to]);
	useEffect(() => {
		if (hosted) return;
		fetch("/api/usage/billing")
			.then((response) => (response.ok ? response.json() : null))
			.then(setBilling)
			.catch(() => {});
	}, [hosted]);

	const filtered = useMemo(
		() => (entries ?? []).filter(({ provider }) => shown.includes(provider)),
		[entries, shown],
	);
	const summary = useMemo(
		() => summarizeUsage(filtered, emptyBudget),
		[filtered],
	);
	const next = shiftPeriod(period, anchor, 1);
	const toggle = (provider: UsageProvider) =>
		setShown((current) =>
			current.includes(provider)
				? current.filter((item) => item !== provider)
				: providerOrder.filter(
						(item) => item === provider || current.includes(item),
					),
		);
	return (
		<BasePage
			maxWidth="6xl"
			title="Usage"
			description="What every model call in the editor costs: our own ledger, priced from a dated table, beside the providers' billed totals."
		>
			{hosted ? (
				<HostedNotice feature="Usage and budgets" />
			) : (
				<div className="grid gap-6">
					<div className="flex flex-wrap items-center gap-3">
						<fieldset className="flex rounded-md border p-0.5">
							{periods.map(({ id, label }) => (
								<Button
									key={id}
									type="button"
									size="sm"
									variant={period === id ? "secondary" : "ghost"}
									aria-pressed={period === id}
									onClick={() => setPeriod(id)}
								>
									{label}
								</Button>
							))}
						</fieldset>
						<div className="flex items-center gap-1">
							<Button
								type="button"
								size="sm"
								variant="ghost"
								aria-label="Earlier"
								onClick={() => setAnchor(shiftPeriod(period, anchor, -1))}
							>
								<ChevronLeft />
							</Button>
							<span className="min-w-40 text-center text-sm font-medium">
								{periodLabel(period, anchor)}
							</span>
							<Button
								type="button"
								size="sm"
								variant="ghost"
								aria-label="Later"
								disabled={next > today()}
								onClick={() => setAnchor(next)}
							>
								<ChevronRight />
							</Button>
						</div>
						<fieldset className="flex flex-wrap gap-1.5" aria-label="Providers">
							{providerOrder.map((provider) => (
								<button
									key={provider}
									type="button"
									aria-pressed={shown.includes(provider)}
									onClick={() => toggle(provider)}
									className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${shown.includes(provider) ? "" : "text-muted-foreground opacity-50"}`}
								>
									<span
										className={`size-2.5 rounded-sm ${providerColors[provider]}`}
									/>
									{usageProviders[provider]}
								</button>
							))}
						</fieldset>
						{error && (
							<p role="alert" className="text-sm text-destructive">
								{error}
							</p>
						)}
					</div>
					{report && <BudgetWarnings warnings={report.summary.warnings} />}
					{report && entries && (
						<>
							<Overview
								report={report}
								summary={summary}
								label={periodLabel(period, anchor)}
								billing={billing}
							/>
							<CostChart
								entries={filtered}
								buckets={range.buckets}
								bucketOf={(at) => bucketOf(period, at)}
								label={(key, long) =>
									period === "year"
										? utcDate(key, {
												month: long ? "long" : "short",
												...(long ? { year: "numeric" } : {}),
											})
										: utcDate(key, {
												...(period === "week" || long
													? { weekday: "short" }
													: {}),
												month: "short",
												day: "numeric",
											})
								}
								every={period === "month" ? 5 : 1}
								usd={usd}
							/>
							<Breakdowns summary={summary} />
							<Recent entries={filtered.slice(-50).reverse()} />
							<BudgetForm
								budget={report.budget}
								onSaved={load}
								spent={report.summary}
							/>
						</>
					)}
				</div>
			)}
		</BasePage>
	);
}

function Overview({
	report,
	summary,
	label,
	billing,
}: {
	report: Report;
	summary: UsageSummary;
	label: string;
	billing: BillingReport | null;
}) {
	const unpriced = summary.byProvider.reduce(
		(sum, row) => sum + row.unpriced,
		0,
	);
	return (
		<div className="grid gap-4 md:grid-cols-2">
			<Card>
				<CardHeader>
					<CardTitle>Total · {label}</CardTitle>
				</CardHeader>
				<CardContent className="grid gap-1 text-sm">
					<span className="text-3xl font-semibold">{usd(summary.cost)}</span>
					<span className="text-muted-foreground">
						{summary.calls} calls · this month {usd(report.summary.cost)}
						{report.budget.monthlyUsd > 0 &&
							` of ${usd(report.budget.monthlyUsd)} budget`}
					</span>
					{unpriced > 0 && (
						<span className="text-muted-foreground">
							{unpriced} calls have no price in the table (OpenArt credits, or
							calls recorded before their model was priced): counted, not
							costed.
						</span>
					)}
					<span className="text-muted-foreground">
						Text prices checked {report.pricesChecked}; image and voice prices{" "}
						{report.mediaPricesChecked}. The ledger counts calls made since it
						was added. Days are in UTC.
					</span>
				</CardContent>
			</Card>
			<Card>
				<CardHeader>
					<CardTitle>Billed by the providers · this month</CardTitle>
				</CardHeader>
				<CardContent className="grid gap-3 text-sm">
					{!billing ? (
						<span className="text-muted-foreground">Asking the providers…</span>
					) : (
						(Object.keys(billing) as (keyof BillingReport)[]).map((key) => {
							const item = billing[key];
							return (
								<div key={key} className="grid">
									<span className="font-medium">
										{providerName(key)}:{" "}
										{item.status === "ok"
											? "amountUsd" in item
												? usd(item.amountUsd)
												: `${item.credits.toLocaleString()} credits left (${item.plan})`
											: item.status === "no-key"
												? "not connected"
												: "unavailable"}
									</span>
									<span className="text-muted-foreground">{item.note}</span>
								</div>
							);
						})
					)}
				</CardContent>
			</Card>
		</div>
	);
}

function BudgetForm({
	budget,
	spent,
	onSaved,
}: {
	budget: Budget;
	spent: UsageSummary;
	onSaved: () => void;
}) {
	const [draft, setDraft] = useState(budget);
	const [status, setStatus] = useState("");
	useEffect(() => setDraft(budget), [budget]);
	const save = async () => {
		const response = await fetch("/api/usage", {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(draft),
		});
		setStatus(response.ok ? "Budget saved." : "The budget could not be saved.");
		if (response.ok) onSaved();
	};
	const number = (value: string) => Math.max(0, Number(value) || 0);
	return (
		<Card>
			<CardHeader>
				<CardTitle>Monthly budget</CardTitle>
			</CardHeader>
			<CardContent className="grid gap-4 text-sm">
				<p className="text-muted-foreground">
					Warnings at 80% and 100%, here and in the Director. Calls are never
					blocked. 0 means no budget. OpenArt's cap is in credits.
				</p>
				<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
					<div className="grid gap-1">
						<Label htmlFor="budget-total">Total (USD)</Label>
						<Input
							id="budget-total"
							type="number"
							min={0}
							step="1"
							value={draft.monthlyUsd}
							onChange={(event) =>
								setDraft({ ...draft, monthlyUsd: number(event.target.value) })
							}
						/>
					</div>
					{(Object.keys(usageProviders) as UsageProvider[]).map((provider) => {
						const row = spent.byProvider.find(({ key }) => key === provider);
						const used =
							provider === "openart"
								? `${row?.credits ?? 0} credits used`
								: `${usd(row?.cost ?? 0)} used`;
						return (
							<div key={provider} className="grid gap-1">
								<Label htmlFor={`budget-${provider}`}>
									{usageProviders[provider]}
									{provider === "openart" ? " (credits)" : " (USD)"}
								</Label>
								<Input
									id={`budget-${provider}`}
									type="number"
									min={0}
									value={draft.providers[provider] ?? 0}
									onChange={(event) => {
										const providers = { ...draft.providers };
										const value = number(event.target.value);
										if (value) providers[provider] = value;
										else delete providers[provider];
										setDraft({ ...draft, providers });
									}}
								/>
								<span className="text-xs text-muted-foreground">{used}</span>
							</div>
						);
					})}
				</div>
				<div className="flex items-center gap-3">
					<Button type="button" onClick={save}>
						Save budget
					</Button>
					<span role="status" className="text-muted-foreground">
						{status}
					</span>
				</div>
			</CardContent>
		</Card>
	);
}

function Table({
	title,
	rows,
	name,
	details,
	className,
}: {
	title: string;
	rows: UsageSummary["byModel"];
	name: (key: string) => string;
	details?: boolean;
	className?: string;
}) {
	return (
		<Card className={className}>
			<CardHeader>
				<CardTitle>{title}</CardTitle>
			</CardHeader>
			<CardContent className="overflow-x-auto">
				{rows.length ? (
					<table className="w-full text-sm">
						{details && (
							<thead className="text-left text-muted-foreground">
								<tr>
									<th className="py-1 pr-2 font-normal">Model</th>
									<th className="py-1 pr-2 font-normal">Units</th>
									<th className="py-1 pr-2 text-right font-normal">Calls</th>
									<th className="py-1 text-right font-normal">Cost</th>
								</tr>
							</thead>
						)}
						<tbody>
							{rows.map((row) => (
								<tr key={row.key} className="border-t">
									<td className="py-1 pr-2">{name(row.key)}</td>
									{details && (
										<td className="py-1 pr-2 text-muted-foreground">
											{units(row.units)}
										</td>
									)}
									<td className="py-1 pr-2 text-right tabular-nums">
										{row.calls}
									</td>
									<td className="py-1 text-right tabular-nums">
										{usd(row.cost)}
										{row.unpriced > 0 && " +"}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				) : (
					<p className="text-sm text-muted-foreground">No calls yet.</p>
				)}
			</CardContent>
		</Card>
	);
}

function Breakdowns({ summary }: { summary: UsageSummary }) {
	return (
		<div className="grid gap-4 md:grid-cols-2">
			<Table
				title="Every model"
				className="md:col-span-2"
				details
				rows={summary.byModel}
				name={(key) => {
					const [provider, ...model] = key.split("/");
					return `${model.join("/")} · ${providerName(provider)}`;
				}}
			/>
			<Table
				title="By provider"
				rows={summary.byProvider}
				name={providerName}
			/>
			<Table title="By job" rows={summary.byJob} name={(key) => key} />
			<Table
				title="By project"
				rows={summary.byProject}
				name={(key) => (key ? `Project ${key.slice(0, 8)}` : "No project")}
			/>
			<p className="self-end text-xs text-muted-foreground">
				Rows: calls, then estimated cost. "+" marks calls with no price in the
				table.
			</p>
		</div>
	);
}

function Recent({ entries }: { entries: UsageEntry[] }) {
	return (
		<Card>
			<CardHeader>
				<CardTitle>Calls in this period (latest 50)</CardTitle>
			</CardHeader>
			<CardContent className="overflow-x-auto">
				{entries.length ? (
					<table className="w-full text-sm">
						<thead className="text-left text-muted-foreground">
							<tr>
								<th className="py-1 pr-2 font-normal">When</th>
								<th className="py-1 pr-2 font-normal">Provider · model</th>
								<th className="py-1 pr-2 font-normal">Job</th>
								<th className="py-1 pr-2 font-normal">Units</th>
								<th className="py-1 text-right font-normal">Cost</th>
							</tr>
						</thead>
						<tbody>
							{entries.map((entry) => (
								<tr key={`${entry.at}-${entry.model}`} className="border-t">
									<td className="py-1 pr-2 tabular-nums">
										{new Date(entry.at).toLocaleString()}
									</td>
									<td className="py-1 pr-2">
										{providerName(entry.provider)} · {entry.model}
									</td>
									<td className="py-1 pr-2">{entry.job}</td>
									<td className="py-1 pr-2">{units(entry.units)}</td>
									<td className="py-1 text-right tabular-nums">
										{entry.costUsd === null ? "not priced" : usd(entry.costUsd)}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				) : (
					<p className="text-sm text-muted-foreground">No calls yet.</p>
				)}
			</CardContent>
		</Card>
	);
}
