import { readFile } from "node:fs/promises";
import { join } from "node:path";
import Link from "next/link";
import { notFound } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { BasePage } from "@/app/base-page";
import { Badge } from "@/components/ui/badge";
import { AddToGuideline } from "@/style-library/components/add-to-guideline";
import { StartVideo } from "@/style-library/components/start-video";
import catalogue from "@/style-library/catalogue.json";
import {
	catalogueSchema,
	formatLabels,
	styleCredit,
	styleSources,
	visibleEntries,
} from "@/style-library/catalogue";

type PageProps = { params: Promise<{ source: string; slug: string }> };

const entries = () => visibleEntries(catalogueSchema.parse(catalogue));

export function generateStaticParams() {
	return entries().map(({ source, slug }) => ({ source, slug }));
}

export async function generateMetadata({ params }: PageProps) {
	const { source, slug } = await params;
	const entry = entries().find(
		(item) => item.source === source && item.slug === slug,
	);
	return { title: entry ? `${entry.name} · Style library` : "Style library" };
}

export default async function StylePage({ params }: PageProps) {
	const { source, slug } = await params;
	const entry = entries().find(
		(item) => item.source === source && item.slug === slug,
	);
	if (!entry) return notFound();
	const text = (
		await readFile(
			join(
				process.cwd(),
				"src",
				"style-library",
				"styles",
				source,
				`${slug}.md`,
			),
			"utf8",
		)
	)
		// The credit header is shown below; drop it and the duplicate title.
		.replace(/^<!--[\s\S]*?-->\s*/, "")
		.replace(/^# .*\n/, "");

	return (
		<BasePage maxWidth="6xl">
			<div className="flex flex-col gap-8">
				<Link
					href="/style-library"
					className="text-muted-foreground hover:text-foreground text-sm"
				>
					← Style library
				</Link>
				<div className="grid gap-8 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
					{styleSources[entry.source].posters ? (
						// biome-ignore lint/performance/noImgElement: small static poster
						<img
							src={`/style-library/${source}/${slug}.webp`}
							alt={`${entry.name} poster`}
							className="w-full rounded-lg border object-cover"
						/>
					) : (
						<div className="bg-muted text-muted-foreground flex aspect-video w-full items-center justify-center rounded-lg border p-6 text-center text-sm">
							{styleSources[entry.source].name} has no poster for this style:
							read its full text below.
						</div>
					)}
					<div className="flex flex-col gap-3">
						<p className="text-muted-foreground text-sm">{entry.category}</p>
						<h1 className="text-3xl font-bold">{entry.name}</h1>
						{entry.nameZh ? (
							<p className="text-muted-foreground">{entry.nameZh}</p>
						) : null}
						<p>{entry.line}</p>
						<div className="flex flex-wrap gap-1.5">
							<Badge
								variant={entry.worksAs === "images" ? "default" : "secondary"}
							>
								{entry.worksAs === "images"
									? "Works as images today"
									: "Needs code-drawn animation"}
							</Badge>
							{entry.formats.map((id) => (
								<Badge key={id} variant="outline">
									{formatLabels[id]}
								</Badge>
							))}
						</div>
						{entry.uses.length ? (
							<p className="text-muted-foreground text-sm">
								Made for: {entry.uses.join(", ")}
							</p>
						) : null}
						<AddToGuideline entry={entry} />
						<div>
							<StartVideo entry={entry} />
						</div>
					</div>
				</div>

				<section className="bg-card flex flex-col gap-4 rounded-lg border p-6">
					<h2 className="text-xl font-semibold">Guideline version</h2>
					<p className="text-muted-foreground text-sm">
						What a brand guideline gets when you add this style.
					</p>
					<div>
						<h3 className="mb-1 font-medium">Story rules</h3>
						<p className="text-sm">{entry.storyRules}</p>
					</div>
					<div className="grid gap-6 md:grid-cols-2">
						<div>
							<h3 className="mb-1 font-medium">Image prompt phrases</h3>
							<ul className="list-disc space-y-1 pl-5 text-sm">
								{entry.visualPromptFragments.map((item) => (
									<li key={item}>{item}</li>
								))}
							</ul>
						</div>
						<div>
							<h3 className="mb-1 font-medium">Avoid</h3>
							<ul className="list-disc space-y-1 pl-5 text-sm">
								{entry.negativeConstraints.map((item) => (
									<li key={item}>{item}</li>
								))}
							</ul>
						</div>
					</div>
				</section>

				<section className="flex flex-col gap-3">
					<h2 className="text-xl font-semibold">Full style text</h2>
					<div className="text-sm leading-relaxed [&_blockquote]:text-muted-foreground [&_blockquote]:border-l-2 [&_blockquote]:pl-4 [&_code]:text-xs [&_h2]:mt-6 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:mt-1 [&_p]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_table]:my-3 [&_table]:w-full [&_td]:border [&_td]:px-2 [&_td]:py-1 [&_td]:align-top [&_th]:border [&_th]:px-2 [&_th]:py-1 [&_th]:text-left">
						<ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
					</div>
				</section>

				<p className="text-muted-foreground border-t pt-4 text-xs">
					{styleCredit(entry)}
				</p>
			</div>
		</BasePage>
	);
}
