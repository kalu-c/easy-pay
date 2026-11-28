"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
	Search,
	Github,
	Moon,
	Sun,
	FileText,
	ArrowUpRight,
	X,
} from "lucide-react";
import { useTheme } from "fumadocs-ui/provider/base";
import { guides, guideHref, repository } from "@/lib/guides";

export function Mark() {
	return (
		<span className="mark" aria-hidden="true">
			<i />
			<i />
			<i />
		</span>
	);
}

export default function Header() {
	const dialog = useRef<HTMLDialogElement>(null);
	const [query, setQuery] = useState("");
	const path = usePathname();
	const router = useRouter();
	const { resolvedTheme, setTheme } = useTheme();
	const matches = guides.filter((g) =>
		(g.title + " " + g.terms)
			.toLowerCase()
			.includes(query.trim().toLowerCase()),
	);
	function open() {
		setQuery("");
		dialog.current?.showModal();
	}
	useEffect(() => {
		function key(e: KeyboardEvent) {
			if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
				e.preventDefault();
				if (dialog.current?.open) dialog.current.close();
				else open();
			}
		}
		window.addEventListener("keydown", key);
		return () => window.removeEventListener("keydown", key);
	}, []);
	return (
		<header className="topbar">
			<div className="bar-inner">
				<Link className="brand" href="/" aria-label="EasyPay home">
					<Mark />
					EasyPay
				</Link>
				<nav className="desktop-nav" aria-label="Main">
					<Link
						aria-current={path.startsWith("/docs") ? "page" : undefined}
						href="/docs/"
					>
						Docs
					</Link>
					<Link href="/#playground">Playground</Link>
				</nav>
				<div className="tools">
					<button
						type="button"
						className="search-trigger"
						onClick={open}
						aria-label="Search documentation"
					>
						<Search size={15} />
						<span>Search docs...</span>
						<kbd>⌘ K</kbd>
					</button>
					<a
						className="icon-btn"
						href={repository}
						aria-label="GitHub repository"
					>
						<Github size={18} />
					</a>
					<button
						type="button"
						className="icon-btn"
						aria-label="Toggle theme"
						onClick={() =>
							setTheme(resolvedTheme === "dark" ? "light" : "dark")
						}
					>
						<Sun className="light-icon" size={18} />
						<Moon className="dark-icon" size={18} />
					</button>
				</div>
			</div>
			<dialog
				ref={dialog}
				className="search-dialog"
				aria-label="Search documentation"
				onClick={(e) => {
					if (e.target === dialog.current) dialog.current.close();
				}}
			>
				<div className="search-box">
					<div className="search-input">
						<Search size={18} />
						<input
							autoFocus
							aria-label="Search guides"
							placeholder="Search documentation..."
							value={query}
							onChange={(e) => setQuery(e.target.value)}
							onKeyDown={(e) => {
								if (e.key === "Enter" && matches[0]) {
									dialog.current?.close();
									router.push(guideHref(matches[0].slug));
								}
							}}
						/>
						<button
							className="icon-btn"
							onClick={() => dialog.current?.close()}
							aria-label="Close search"
						>
							<X size={16} />
						</button>
					</div>
					<div className="search-list">
						{matches.map((g) => (
							<Link
								key={g.slug}
								href={guideHref(g.slug)}
								onClick={() => dialog.current?.close()}
							>
								<FileText size={16} />
								{g.title}
								<ArrowUpRight size={14} />
							</Link>
						))}
						{matches.length === 0 && <p>No matching guides.</p>}
					</div>
				</div>
			</dialog>
		</header>
	);
}
