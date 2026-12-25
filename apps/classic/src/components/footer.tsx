import Link from "next/link";
import Image from "next/image";
import { DEFAULT_LOGO_URL, REPO_URL, SITE_INFO } from "@/site/brand";

const links = {
	App: [
		{ label: "Projects", href: "/projects" },
		{ label: "Brand guidelines", href: "/brand-guidelines" },
		{ label: "Style library", href: "/style-library" },
		{ label: "Usage", href: "/usage" },
	],
	About: [
		{ label: "Source code", href: REPO_URL },
		{ label: "Report a problem", href: `${REPO_URL}/issues` },
		{ label: "Licence", href: `${REPO_URL}/blob/main/LICENSE` },
		{ label: "Privacy", href: "/privacy" },
	],
};

export function Footer() {
	return (
		<footer className="bg-background border-t">
			<div className="mx-auto max-w-5xl px-8 py-10">
				<div className="mb-8 grid grid-cols-1 gap-12 md:grid-cols-2">
					<div className="max-w-sm md:col-span-1">
						<div className="mb-4 flex items-center justify-start gap-2">
							<Image
								src={DEFAULT_LOGO_URL}
								alt=""
								width={24}
								height={24}
								className="invert dark:invert-0"
							/>
							<span className="text-lg font-bold">{SITE_INFO.title}</span>
						</div>
						<p className="text-muted-foreground text-sm md:text-left">
							{SITE_INFO.description}
						</p>
					</div>

					<div className="flex items-start justify-start gap-12 py-2">
						{Object.entries(links).map(([category, items]) => (
							<div key={category} className="flex flex-col gap-2">
								<h3 className="text-foreground font-semibold">{category}</h3>
								<ul className="space-y-2 text-sm">
									{items.map((link) => (
										<li key={link.href}>
											<Link
												href={link.href}
												className="text-muted-foreground hover:text-foreground transition-colors"
												target={
													link.href.startsWith("http") ? "_blank" : undefined
												}
												rel={
													link.href.startsWith("http")
														? "noopener noreferrer"
														: undefined
												}
											>
												{link.label}
											</Link>
										</li>
									))}
								</ul>
							</div>
						))}
					</div>
				</div>

				<p className="text-muted-foreground pt-2 text-sm">
					Open source under the MIT licence. Built on OpenCut, and not
					affiliated with it.
				</p>
			</div>
		</footer>
	);
}
