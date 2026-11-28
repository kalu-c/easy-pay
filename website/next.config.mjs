import { createMDX } from "fumadocs-mdx/next";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
export default createMDX()({
	output: "export",
	trailingSlash: true,
	outputFileTracingRoot: root,
	devIndicators: false,
});
