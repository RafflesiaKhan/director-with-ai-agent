import { ApiKeysDialog } from "@/settings/api-keys-dialog";
import { ThemeProvider } from "next-themes";
import "./globals.css";
import { Toaster } from "../components/ui/sonner";
import { TooltipProvider } from "../components/ui/tooltip";
import { baseMetaData } from "./metadata";
import { LocalTelemetry } from "@/settings/local-telemetry";
import { DM_Sans, JetBrains_Mono } from "next/font/google";

const siteFont = DM_Sans({
	subsets: ["latin"],
	variable: "--font-dm-sans",
	display: "swap",
});
const codeFont = JetBrains_Mono({
	subsets: ["latin"],
	variable: "--font-jetbrains-mono",
	display: "swap",
});

export const metadata = baseMetaData;

export default function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	return (
		<html lang="en" suppressHydrationWarning>
			<body
				className={`${siteFont.className} ${codeFont.variable} font-sans antialiased`}
			>
				<ThemeProvider
					attribute="class"
					defaultTheme="dark"
					disableTransitionOnChange={true}
				>
					<TooltipProvider>
						<Toaster />
						<ApiKeysDialog />
						<LocalTelemetry disabled={process.env.NODE_ENV === "development"} />
						{children}
					</TooltipProvider>
				</ThemeProvider>
			</body>
		</html>
	);
}
