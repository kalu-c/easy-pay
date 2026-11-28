import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { RootProvider } from "fumadocs-ui/provider/next";
import Link from "next/link";
import Header, { Mark } from "@/components/header";
import { repository } from "@/lib/guides";
import "./globals.css";

export const metadata: Metadata = {
	metadataBase: new URL("https://easypay.kalu.dev"),
	title: {
		default: "EasyPay — Ethiopian payments for TypeScript",
		template: "%s · EasyPay",
	},
	description:
		"Build a custom Chapa checkout with EasyPay. Explore direct payments, OTP authorization and server-side order verification.",
};

export default function Layout({
	children,
}: Readonly<{ children: React.ReactNode }>) {
	return (
		<html
			lang="en"
			suppressHydrationWarning
			className={`${GeistSans.variable} ${GeistMono.variable}`}
		>
			<body>
				<RootProvider
					search={{ enabled: false }}
					theme={{ defaultTheme: "system", enableSystem: true }}
				>
					<a className="skip" href="#main">
						Skip to content
					</a>
					<Header />
					{children}
					<footer>
						<div className="footer-inner">
							<Link href="/" className="footer-brand">
								<Mark />
								EasyPay
							</Link>
							<span>MIT licensed</span>
							<a href={repository}>GitHub ↗</a>
							<a href="https://developer.chapa.co/">Chapa docs ↗</a>
						</div>
					</footer>
				</RootProvider>
			</body>
		</html>
	);
}
