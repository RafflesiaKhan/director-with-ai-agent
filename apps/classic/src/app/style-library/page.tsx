import { BasePage } from "@/app/base-page";
import catalogue from "@/style-library/catalogue.json";
import { catalogueSchema, visibleEntries } from "@/style-library/catalogue";
import { StyleBrowser } from "@/style-library/components/style-browser";

export const metadata = { title: "Style library" };

export default function StyleLibraryPage() {
	const styles = visibleEntries(catalogueSchema.parse(catalogue)).map(
		({
			source,
			slug,
			name,
			nameZh,
			category,
			line,
			uses,
			formats,
			worksAs,
		}) => ({
			source,
			slug,
			name,
			nameZh,
			category,
			line,
			uses,
			formats,
			worksAs,
		}),
	);
	return (
		<BasePage
			maxWidth="full"
			title="Style library"
			description="Ready-made video looks to explore, add to a brand guideline, or start a video in."
		>
			{styles.length ? (
				<StyleBrowser styles={styles} />
			) : (
				<p className="text-muted-foreground text-sm" role="status">
					The style library is available in the local app.
				</p>
			)}
		</BasePage>
	);
}
