import { readFileSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { join } from "node:path";

export const CONTENT_DIR = "src/content/blog";

export async function findMarkdownFiles(dir = CONTENT_DIR) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await findMarkdownFiles(full)));
    else if (/\.(md|markdown)$/i.test(entry.name)) files.push(full);
  }
  return files;
}

// 与 src/lib/permalink.ts 的路由规则一致：/YYYY/MM/DD/slug/
function slugify(value) {
  return value
    .replace(/[^\p{M}\p{L}\p{Nd}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
}

// Route → markdown source for every content-backed page. Mirrors the routing in
// src/lib/permalink.ts (blog), src/pages/portfolio/[slug].astro and
// src/lib/footprints.ts (footprintSlug): those file stems are already slugs.
/** @returns {Promise<Map<string, string>>} */
export async function contentRoutes() {
  const routes = new Map();
  const base = (file) => file.split(/[/\\]/).pop();
  for (const file of await findMarkdownFiles("src/content/blog")) {
    const match = base(file).match(/^(\d{4})-(\d{1,2})-(\d{1,2})-(.+)\.(md|markdown)$/i);
    if (match) {
      routes.set(`/${match[1]}/${match[2].padStart(2, "0")}/${match[3].padStart(2, "0")}/${slugify(match[4])}/`, file);
    }
  }
  for (const dir of ["portfolio", "footprints"]) {
    for (const file of await findMarkdownFiles(`src/content/${dir}`)) {
      routes.set(`/${dir}/${base(file).replace(/\.(md|markdown)$/i, "")}/`, file);
    }
  }
  return routes;
}

export function stripCodeBlocks(text) {
  return text
    .replace(/^```[\s\S]*?^```/gm, "")
    .replace(/^~~~[\s\S]*?^~~~/gm, "");
}

export function readMarkdownFiles(files) {
  return files.map((file) => ({
    file: file.replaceAll("\\", "/"),
    text: readFileSync(file, "utf8"),
  }));
}

export function extractMarkdownLinks(text) {
  const clean = stripCodeBlocks(text);
  const refs = [];
  const markdown = /!?\[[^\]]*\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)/g;
  const html = /<(a|img)\b[^>]*\b(?:href|src)=["']([^"']+)["'][^>]*>/gi;
  let match;
  while ((match = markdown.exec(clean)) !== null) {
    refs.push({ url: match[1], kind: match[0].startsWith("!") ? "image" : "link" });
  }
  while ((match = html.exec(clean)) !== null) {
    refs.push({ url: match[2], kind: match[1].toLowerCase() === "img" ? "image" : "link" });
  }
  return refs
    .map((ref) => ({ ...ref, url: ref.url.trim() }))
    .filter((ref) => ref.url && !ref.url.startsWith("#"));
}
