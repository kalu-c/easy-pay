import Link from "next/link";
import {
	ArrowRight,
	ArrowUpRight,
	BookOpen,
	Code2,
	Layers3,
	ShieldCheck,
} from "lucide-react";
import Checkout from "@/components/checkout";

const cards = [
	{
		href: "/docs/installation/",
		title: "Installation",
		text: "Set up the SDK and configure your server keys.",
		Icon: Code2,
	},
	{
		href: "/docs/direct-payments/",
		title: "Direct payments",
		text: "Handle mobile approvals and OTPs in your checkout.",
		Icon: Layers3,
	},
	{
		href: "/docs/verification/",
		title: "Order verification",
		text: "Match a payment to its order before fulfillment.",
		Icon: ShieldCheck,
	},
];
export default function Home() {
	return (
		<main id="main" className="home wrap">
			<section className="hero">
				<div className="hero-content">
					<Link
						className="version-link"
						href="/docs/installation/#build-the-source-preview"
					>
						<span className="version-dot" />
						SDK preview <span aria-hidden="true">/</span> Direct payments{" "}
						<ArrowRight size={13} />
					</Link>
					<h1>
						Ethiopian payments,
						<br />
						<em>in your checkout.</em>
					</h1>
					<p>
						A TypeScript SDK for Chapa. Accept mobile payments, handle OTPs, and
						verify orders from your own app.
					</p>
					<div className="actions">
						<Link href="/docs/installation/" className="primary">
							Get started <ArrowRight size={16} />
						</Link>
						<Link href="/docs/" className="secondary">
							<BookOpen size={16} />
							Read the docs
						</Link>
					</div>
				</div>
				<Checkout />
			</section>
			<section className="guide-section">
				<div className="section-title">
					<h2>Explore the docs</h2>
					<Link href="/docs/">
						All guides <ArrowRight size={14} />
					</Link>
				</div>
				<div className="guide-grid">
					{cards.map(({ href, title, text, Icon }) => (
						<Link className="guide-card" href={href} key={href}>
							<div className="card-icons">
								<Icon size={21} />
								<ArrowUpRight size={16} />
							</div>
							<h3>{title}</h3>
							<p>{text}</p>
						</Link>
					))}
				</div>
			</section>
		</main>
	);
}
