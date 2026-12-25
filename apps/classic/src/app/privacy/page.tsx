import type { Metadata } from "next";
import { BasePage } from "@/app/base-page";
import { REPO_URL, SITE_INFO } from "@/site/brand";

export const metadata: Metadata = {
	title: `Privacy - ${SITE_INFO.title}`,
	description: "Where your work is saved, and what is sent to other services.",
};

const sections = [
	{
		title: "Where your work is saved",
		items: [
			"When you run the app on your own computer, projects, media and usage records are saved in a folder on that computer, or in a Docker volume if you use Docker.",
			"Some preferences are kept in your browser.",
			"There are no accounts, and the people who make this project don't receive your work.",
			"If you open a copy that someone else hosts, projects are saved in your browser, and requests to AI and media services pass through that person's server.",
		],
	},
	{
		title: "What is sent to other services",
		items: [
			"AI tools send what they need to the provider you choose, such as prompts, scripts, text to be spoken and reference images. That provider's privacy terms apply.",
			"Searches for stock media, music, sounds, icons and GIFs go to the service being searched, and importing from a link contacts that site.",
			"Library sounds, songs, emoji and previews are downloaded from OpenFilm when you use them.",
			"Captions made in the Captions tab are transcribed in your browser. The speech model is downloaded from Hugging Face the first time.",
		],
	},
	{
		title: "API keys",
		items: [
			"Keys in your .env or .env.local file stay on your computer's local server and are only sent to the provider they belong to.",
			"On a copy that someone else hosts, keys you enter are kept in your browser and pass through that person's server with each request.",
		],
	},
	{
		title: "Analytics",
		items: [
			"The app has no analytics or tracking.",
			"Tools it is built with may have their own. For example, Next.js collects anonymous usage data when you run from source, unless you turn it off. The Docker version turns it off.",
		],
	},
];

export default function PrivacyPage() {
	return (
		<BasePage
			title="Privacy"
			description="Where your work is saved, and what is sent to other services."
		>
			{sections.map((section) => (
				<section key={section.title} className="flex flex-col gap-3">
					<h2 className="text-2xl font-semibold">{section.title}</h2>
					<ul className="text-muted-foreground list-disc space-y-2 pl-6">
						{section.items.map((item) => (
							<li key={item}>{item}</li>
						))}
					</ul>
				</section>
			))}
			<p>
				Questions? Open an issue in the{" "}
				<a
					href={`${REPO_URL}/issues`}
					target="_blank"
					rel="noopener noreferrer"
					className="underline"
				>
					project's repository
				</a>
				. Issues are public, so leave out anything private.
			</p>
		</BasePage>
	);
}
