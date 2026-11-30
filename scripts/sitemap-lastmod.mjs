// Post-build: stamp each sitemap <url> with the last commit that changed what
// the page shows, so <lastmod> reflects real edits. It used to be the build
// time, i.e. every page "changed" on every deploy, which is the pattern
// crawlers learn to ignore.
//
//   content pages (posts, portfolio, footprints) → their markdown file
//   everything else → the newest of the page's own file and what it lists
//
// The dates come from the git history, so CI checks out the full history
// (fetch-depth: 0). Where it is missing the build time is kept instead.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { contentRoutes } from "./content-utils.mjs";

const dist = new URL("../dist/", import.meta.url);
const BUILD_TIME = new Date();

function git(...args) {
  try {
    return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return ""; // no repository here, or a path git knows nothing about
  }
}

// A shallow clone (or an exported tree) has no history to read dates from.
const NO_HISTORY = git("rev-parse", "--is-shallow-repository") !== "false";

const commitDates = new Map();
/** ISO date of the last commit that touched `path`, or "" if there is none. */
function lastCommit(path, follow = false) {
  const key = `${follow ? "f" : "n"}:${path}`;
  if (!commitDates.has(key)) {
    // --follow is for single files only: a moved file keeps its history.
    commitDates.set(key, existsSync(path) ? git("log", "-1", ...(follow ? ["--follow"] : []), "--format=%cI", "--", path) : "");
  }
  return commitDates.get(key);
}

function newest(paths, follow = false) {
  const times = paths.map((path) => Date.parse(lastCommit(path, follow))).filter(Number.isFinite);
  return times.length ? new Date(Math.max(...times)) : null;
}

function pageFiles(pathname) {
  const route = pathname.replace(/^\/|\/$/g, "");
  return route ? [`src/pages/${route}.astro`, `src/pages/${route}/index.astro`] : ["src/pages/index.astro"];
}

// What a page shows besides its own file: the collection (or data file) it lists.
const LISTS = {
  "/": ["src/content/blog", "src/content/portfolio"],
  "/archive/": ["src/content/blog"],
  "/tags/": ["src/content/blog"],
  "/portfolio/": ["src/content/portfolio"],
  "/footprints/": ["src/content/footprints"],
  "/tools/": ["src/data/tools.ts"],
  "/skills/": ["src/data/skills.ts"],
  "/about/": ["src/content/about.md"],
};

const sources = NO_HISTORY ? new Map() : await contentRoutes();

/** @returns {Date | null} null when the history has no date for the page */
function lastmodFor(pathname) {
  if (NO_HISTORY) return null;
  const content = sources.get(pathname);
  if (content) return newest([content], true);
  return newest([...pageFiles(pathname), ...(LISTS[pathname] ?? [])]);
}

let fromGit = 0;
const fromBuildTime = [];
for (const file of readdirSync(dist).filter((name) => /^sitemap-\d+\.xml$/.test(name))) {
  const path = new URL(file, dist);
  const xml = readFileSync(path, "utf8");
  const updated = xml.replace(/<url>[\s\S]*?<\/url>/g, (block) => {
    const loc = block.match(/<loc>([^<]+)<\/loc>/)?.[1];
    if (!loc) return block;
    const pathname = decodeURIComponent(new URL(loc).pathname);
    const date = lastmodFor(pathname);
    if (date) fromGit += 1;
    else fromBuildTime.push(pathname);
    const tag = `<lastmod>${(date ?? BUILD_TIME).toISOString()}</lastmod>`;
    return /<lastmod>[^<]*<\/lastmod>/.test(block)
      ? block.replace(/<lastmod>[^<]*<\/lastmod>/, tag)
      : block.replace("</loc>", `</loc>${tag}`);
  });
  if (updated !== xml) writeFileSync(path, updated);
}

if (NO_HISTORY) {
  console.warn(`[sitemap-lastmod] no git history (shallow clone or exported tree): every url keeps the build time ${BUILD_TIME.toISOString()}`);
} else {
  for (const pathname of fromBuildTime) console.warn(`[sitemap-lastmod] no commit date for ${pathname}; using the build time`);
  console.log(`[sitemap-lastmod] ${fromGit} urls stamped from git history, ${fromBuildTime.length} from build time`);
}
