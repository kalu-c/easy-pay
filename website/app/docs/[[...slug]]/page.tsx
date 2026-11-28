import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowRight, ChevronRight } from "lucide-react";
import mdxComponents from "fumadocs-ui/mdx";
import { source } from "@/lib/source";
import { guides, guideHref } from "@/lib/guides";

type Props = { params: Promise<{ slug?: string[] }> };
export function generateStaticParams() {
	return source.generateParams();
}
export const dynamicParams = false;
export async function generateMetadata({ params }: Props) {
	const page = source.getPage((await params).slug);
	return { title: page?.data.title, description: page?.data.description };
}
export default async function Docs({ params }: Props) {
	const slug = (await params).slug;
	const page = source.getPage(slug);
	if (!page) notFound();
	const active = (slug ?? []).join("/");
	const current = guides.findIndex((g) => g.slug === active);
	const next = guides[current + 1];
	const Body = page.data.body;
	const Nav = (
		<nav aria-label="Documentation">
			{guides.map((g, i) => (
				<div key={g.slug}>
					{guides[i - 1]?.group !== g.group && <h3>{g.group}</h3>}
					<Link
						aria-current={active === g.slug ? "page" : undefined}
						href={guideHref(g.slug)}
					>
						{g.title}
					</Link>
				</div>
			))}
		</nav>
	);
	return (
		<main id="main" className="docs-wrap">
			<aside className="sidebar">{Nav}</aside>
			<article className="article">
				<details className="mobile-docnav">
					<summary>Browse guides</summary>
					{Nav}
				</details>
				<div className="crumb">
					<Link href="/docs/">Docs</Link>
					<ChevronRight size={12} />
					{guides[current]?.group}
				</div>
				<h1>{page.data.title}</h1>
				<p className="intro">{page.data.description}</p>
				<div className="prose">
					<Body components={mdxComponents} />
				</div>
				{next && (
					<Link className="next-link" href={guideHref(next.slug)}>
						Next guide{" "}
						<strong>
							{next.title} <ArrowRight size={15} />
						</strong>
					</Link>
				)}
			</article>
			<aside className="toc">
				<h3>On this page</h3>
				{page.data.toc.map((h) => (
					<a key={h.url} href={h.url}>
						{h.title}
					</a>
				))}
			</aside>
		</main>
	);
}
