import rss from "@astrojs/rss";
import type { APIContext } from "astro";
import { excerpt, getPosts } from "../lib/posts";
import { escapeXml } from "../lib/xml";
import { RSS_GUID_ORIGIN, SITE } from "../consts";

export async function GET(context: APIContext) {
  const posts = await getPosts();
  const site = context.site ?? SITE.url;
  return rss({
    title: SITE.seoTitle,
    description: SITE.description,
    site,
    // RSS 2.0 has no author name: <author> must be an email address, so the
    // name goes in <dc:creator>. atom is for the feed's own <link rel="self">.
    xmlns: { dc: "http://purl.org/dc/elements/1.1/", atom: "http://www.w3.org/2005/Atom" },
    items: posts.map((p) => ({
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
    })),
    customData: [
      `<language>zh-cn</language>`,
      `<managingEditor>${escapeXml(`${SITE.email} (${SITE.author})`)}</managingEditor>`,
      `<webMaster>${escapeXml(`${SITE.email} (${SITE.author})`)}</webMaster>`,
      `<atom:link rel="self" type="application/rss+xml" href="${new URL("feed.xml", site).href}" />`,
    ].join(""),
  });
}
