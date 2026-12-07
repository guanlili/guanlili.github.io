// Full-text RSS feed: same items as /feed.xml but with rendered HTML bodies.
// Kept as a separate endpoint so existing excerpt-feed subscribers are
// unaffected; readers discover it via the second <link rel="alternate">.
import rss from "@astrojs/rss";
import { render } from "astro:content";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import type { APIContext } from "astro";
import { excerpt, getPosts, type LoadedPost } from "../lib/posts";
import { escapeXml } from "../lib/xml";
import { RSS_GUID_ORIGIN, SITE } from "../consts";

// Every item carries a whole rendered article, and with all posts the feed came
// to 1.5MB per fetch. Readers only ever need items newer than their last poll.
const FULL_FEED_LIMIT = 20;

const ABSOLUTE = (html: string) =>
  html.replace(/(\s(?:src|href)=")\/(?!\/)/g, `$1${SITE.url}/`);

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) {
        const index = i++;
        results[index] = await fn(items[index]);
      }
    }),
  );
  return results;
}

export async function GET(context: APIContext) {
  // getPosts() returns newest first.
  const posts = (await getPosts()).slice(0, FULL_FEED_LIMIT);
  const site = context.site ?? SITE.url;
  const container = await AstroContainer.create();

  const items = await mapLimit(posts, 8, async (p: LoadedPost) => {
    let content: string | undefined;
    try {
      const { Content } = await render(p.entry);
      content = ABSOLUTE(await container.renderToString(Content));
    } catch {
      content = undefined; // fall back to the excerpt-only item
    }
    return {
      title: p.entry.data.title,
      pubDate: p.entry.data.date,
      description:
        p.entry.data.description ??
        p.entry.data.subtitle ??
        excerpt(p.entry.body ?? "", 180),
      link: p.route.path,
      // Overrides the guid @astrojs/rss derives from `site` (see RSS_GUID_ORIGIN).
      customData: [
        `<guid isPermaLink="true">${new URL(p.route.path, RSS_GUID_ORIGIN).href}</guid>`,
        `<dc:creator>${escapeXml(p.entry.data.author ?? SITE.author)}</dc:creator>`,
      ].join(""),
      categories: p.entry.data.tags,
      ...(content ? { content } : {}),
    };
  });

  return rss({
    title: `${SITE.seoTitle} · 全文 Full-text`,
    description: SITE.description,
    site,
    // RSS 2.0 has no author name: <author> must be an email address, so the
    // name goes in <dc:creator>. atom is for the feed's own <link rel="self">.
    xmlns: { dc: "http://purl.org/dc/elements/1.1/", atom: "http://www.w3.org/2005/Atom" },
    items,
    customData: [
      `<language>zh-cn</language>`,
      `<managingEditor>${escapeXml(`${SITE.email} (${SITE.author})`)}</managingEditor>`,
      `<webMaster>${escapeXml(`${SITE.email} (${SITE.author})`)}</webMaster>`,
      `<atom:link rel="self" type="application/rss+xml" href="${new URL("feed-full.xml", site).href}" />`,
    ].join(""),
  });
}
