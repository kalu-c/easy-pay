import Link from "next/link";
export default function NotFound() {
	return (
		<main id="main" className="wrap missing">
			<h1>Page not found</h1>
			<p>Browse the guides to find a payment integration.</p>
			<Link className="primary" href="/docs/">
				Open documentation →
			</Link>
		</main>
	);
}
