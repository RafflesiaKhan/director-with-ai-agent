import type { Guideline } from "./schema";

export function guidelineMarkdown(guideline: Guideline) {
	const rendered = (value: unknown) =>
		value
			? `\`\`\`json\n${JSON.stringify(value, null, 2)}\n\`\`\``
			: "_Not specified._";
	const section = (title: string, value: unknown) =>
		`\n## ${title}\n\n${rendered(value)}\n`;
	return `# ${guideline.identity.channelName}\n\n- ID: ${guideline.id}\n- Status: ${guideline.status}\n- Revision: ${guideline.revision}\n${section("Identity", guideline.identity)}${section("Audience", guideline.audience)}${section("Editorial", guideline.editorial)}${section("Story and hooks", guideline.storyAndHooks)}${section("Narration and voice cast", guideline.narration)}${section("Visual identity", guideline.visualIdentity)}${section("Captions", guideline.captions)}${section("Sound", guideline.sound)}${section("Titles and thumbnails", guideline.titlesAndThumbnails)}${section("Production defaults", guideline.productionDefaults)}${section("Examples", guideline.examples)}${section("Styles", guideline.styles)}`;
}
