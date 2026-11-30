// Build-time image dimension cache.
// Pre-populate via `await preheat(markdownDir)` before the Astro build starts.
// The rehype plugin then reads dimensions synchronously from the cache file.

import { writeFileSync, readFileSync, existsSync } from "node:fs";
import { resolve, join } from "node:path";
import { readdir } from "node:fs/promises";
import http from "node:http";
import https from "node:https";
import probe from "probe-image-size";

const CACHE_FILE = resolve(".image-dimensions.json");
const TIMEOUT_MS = 8000;
const CONCURRENCY = 12;
const FAILED_KEY = "__failed";
const RETRY_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
// CI shares its cache file between runs (actions/cache in deploy.yml), so a
// failure there is usually a hiccup on the way to the image host. It has to be
// retried on the very next run instead of sitting out the local backoff.
const RETRY_FAILED = process.env.CI === "true";
// How many images may end up without dimensions before the CLI step fails
// (scripts/preheat-images.mjs). The local backoff is honored only while it
// would hide at most this many: more looks like a network problem rather than
// a few broken links, so those are retried right away.
export const MAX_MISSING_IMAGES = 5;

let cache = {};

// ── Public sync API (used by rehype plugin) ──────────────────────

export function loadCache() {
  if (existsSync(CACHE_FILE)) {
    try {
      cache = JSON.parse(readFileSync(CACHE_FILE, "utf8"));
    } catch {
      cache = {};
    }
  }
}

export function getCached(url) {
  const entry = cache[url];
  return entry && typeof entry.w === "number" && typeof entry.h === "number"
    ? entry
    : null;
}

const localCache = new Map();

/** Dimensions of a file under public/, e.g. "/img/a.webp"; null if unreadable. */
export function getLocalDimensions(publicPath) {
  if (!localCache.has(publicPath)) {
    let entry = null;
    try {
      const r = probe.sync(readFileSync(resolve("public", publicPath.replace(/^\/+/, "").split(/[?#]/)[0])));
      if (r?.width && r?.height) entry = { w: r.width, h: r.height };
    } catch {
      // missing or unsupported file
    }
    localCache.set(publicPath, entry);
  }
  return localCache.get(publicPath);
}

// ── Pre-build population ─────────────────────────────────────────

/** Recursively find all .md files under a directory */
async function findMarkdownFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await findMarkdownFiles(full)));
    } else if (entry.name.endsWith(".md") || entry.name.endsWith(".markdown")) {
      files.push(full);
    }
  }
  return files;
}

/** Extract all remote image URLs from markdown files */
async function collectImageUrls(dirs) {
  const files = (await Promise.all(dirs.map(findMarkdownFiles))).flat();
  const urls = new Set();
  const mdImageRe = /!\[[^\]]*\]\((https?:\/\/[^\s)]+)(?:\s+["'][^"']*["'])?\)/g;
  const htmlImageRe = /<img\b[^>]*\bsrc=["'](https?:\/\/[^"']+)["'][^>]*>/gi;
  const coverRe = /^(?:cover|header-img):\s*["']?(https?:\/\/[^"'\s]+)["']?\s*$/mgi;
  // Footprint `photos` entries, block or flow style: `- src: "…"` / `{ src: "…" }`.
  const photoRe = /\bsrc:\s*["']?(https?:\/\/[^"'\s,}]+)/g;
  for (const f of files) {
    const text = readFileSync(f, "utf8");
    let m;
    while ((m = mdImageRe.exec(text)) !== null) {
      urls.add(m[1]);
    }
    while ((m = htmlImageRe.exec(text)) !== null) {
      urls.add(m[1]);
    }
    while ((m = coverRe.exec(text)) !== null) {
      urls.add(m[1]);
    }
    while ((m = photoRe.exec(text)) !== null) {
      urls.add(m[1]);
    }
  }
  return [...urls];
}

function failedCache() {
  cache[FAILED_KEY] ||= {};
  return cache[FAILED_KEY];
}

function recentlyFailed(url) {
  if (RETRY_FAILED) return false;
  const failedAt = failedCache()[url];
  return typeof failedAt === "number" && Date.now() - failedAt < RETRY_AFTER_MS;
}

// probe-image-size hands the URL to http.request() unchanged, which rejects a
// path with raw non-ASCII characters (ERR_UNESCAPED_CHARACTERS). Encode just
// those runs; existing %XX escapes are left alone.
const encodeUrl = (url) => url.replace(/[^\x00-\x7F]+/g, (run) => encodeURI(run));

// Dedicated keep-alive agents, closed again once preheat() is done. On the
// default global agent the pooled COS connections stayed open after the last
// probe and held the process for about a minute until the server dropped them.
function openAgents() {
  return {
    "http:": new http.Agent({ keepAlive: true }),
    "https:": new https.Agent({ keepAlive: true }),
  };
}

/** Probe a single URL, return { url, w, h } or null */
async function probeOne(url, agents) {
  const cached = getCached(url);
  if (cached) return cached;
  if (recentlyFailed(url)) return null;

  try {
    const r = await probe(encodeUrl(url), { timeout: TIMEOUT_MS, agent: agents[new URL(url).protocol] });
    if (r && r.width && r.height) {
      const entry = { w: r.width, h: r.height };
      cache[url] = entry;
      delete failedCache()[url];
      return entry;
    }
  } catch {
    // timeout, non-image, DNS fail — skip silently
  }
  failedCache()[url] = Date.now();
  return null;
}

/** Run probes with bounded concurrency */
async function probeAll(urls, agents) {
  let i = 0;
  const results = [];
  async function worker() {
    while (i < urls.length) {
      const url = urls[i++];
      const r = await probeOne(url, agents);
      if (r) results.push({ url, ...r });
    }
  }
  const workers = Array.from({ length: Math.min(CONCURRENCY, urls.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

// Markdown directories that are scanned for remote images. Portfolio is in
// here because its covers are only referenced from its own frontmatter.
export const IMAGE_CONTENT_DIRS = [
  "src/content/blog",
  "src/content/footprints",
  "src/content/portfolio",
];

/**
 * Pre-build step: scan all markdown, probe remote image dimensions, save cache.
 * `npm run verify` runs it first from scripts/preheat-images.mjs; the hook in
 * astro-image-cache.mjs is the fallback for a direct `astro build` or dev.
 * Resolves once the cache file is up to date, with the images that still have
 * no dimensions: { total, probed, missing: string[] }.
 */
export async function preheat(contentDirs) {
  loadCache();
  const failed = failedCache();
  const cachedCount = Object.keys(cache).filter((k) => k !== FAILED_KEY).length;

  const urls = await collectImageUrls([contentDirs].flat());
  const notCached = urls.filter((u) => !getCached(u));
  const onBackoff = notCached.filter(recentlyFailed);
  const uncached = onBackoff.length <= MAX_MISSING_IMAGES ? notCached.filter((u) => !recentlyFailed(u)) : notCached;
  const skippedFailed = notCached.length - uncached.length;
  const stillMissing = () => urls.filter((u) => !getCached(u));

  if (uncached.length === 0) {
    console.log(
      `[image-cache] All ${urls.length} image dimensions cached or recently failed ` +
        `(${cachedCount} cached, ${Object.keys(failed).length} failed).`,
    );
    return { total: urls.length, probed: 0, missing: stillMissing() };
  }

  console.log(
    `[image-cache] Probing ${uncached.length} images ` +
      `(${cachedCount} cached, ${Math.max(0, skippedFailed)} skipped failed)...`,
  );
  const agents = openAgents();
  try {
    await probeAll(uncached, agents);
    // Timeouts cluster: a slow moment on the way to the image host fails a
    // handful of requests at once. Give whatever is missing one more pass
    // before it counts against MAX_MISSING_IMAGES.
    const firstPass = stillMissing();
    if (firstPass.length) {
      for (const url of firstPass) delete failedCache()[url];
      await probeAll(firstPass, agents);
    }
  } finally {
    for (const agent of Object.values(agents)) agent.destroy();
  }
  const missing = stillMissing();
  console.log(
    `[image-cache] Got ${uncached.length - missing.length}/${uncached.length} dimensions; ` +
      `${missing.length} still without dimensions. Saving cache.`,
  );
  for (const url of missing) console.warn(`[image-cache] no dimensions for ${url}`);

  writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2));
  return { total: urls.length, probed: uncached.length, missing };
}
