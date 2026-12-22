// Build once from the public corpus. No text index or per-reader state is shipped.
export interface ReadingSource {
  path: string;
  title: string;
  subtitle?: string;
  description?: string;
  tags: string[];
  related: string[];
  text: string;
  links: string[];
}

const segmenter = new Intl.Segmenter("zh", { granularity: "word" });
const MIN_SIMILARITY = 0.14;
const generic = new Set(["ai", "llm", "大模型", "实战", "指南", "教程", "技术", "一个", "我们", "如何", "使用"]);

function terms(post: ReadingSource) {
  // A matching tag can reinforce a term in the writing, never supply one by itself.
  const labels = new Set(post.tags.map((tag) => tag.normalize("NFKC").toLowerCase()));
  const words = new Map<string, number>();
  function add(text: string, weight: number) {
    for (const part of segmenter.segment(text.normalize("NFKC").toLowerCase())) {
      const word = part.segment;
      if (!part.isWordLike || word.length < 2 || !/\p{L}/u.test(word) || generic.has(word)) continue;
      // Seeing a term in several fields helps only as much as the strongest field.
      words.set(word, Math.max(words.get(word) ?? 0, labels.has(word) ? weight + 1 : weight));
    }
  }
  add(post.title, 5);
  add([post.subtitle, post.description].join(" "), 3);
  add(post.text, 1);
  return words;
}

export function articleLinks(markdown: string): string[] {
  const paths = new Set<string>();
  const links = /(?:\]\(|href=["'])(?:https?:\/\/(?:lilipear\.com|guanlili\.github\.io))?(\/\d{4}\/\d{2}\/\d{2}\/[^\s/#?)"']+)\/?/gi;
  for (const [, path] of markdown.replace(/```[\s\S]*?```/g, "").matchAll(links)) {
    try {
      paths.add(decodeURIComponent(path) + "/");
    } catch {
      // A malformed escape in an old link must not break unrelated articles.
    }
  }
  return [...paths];
}

// Cosine similarity over a weighted, inverse-document-frequency vector. Rare
// concepts matter more than recurring words or the length of a post.
function vectors(posts: ReadingSource[]) {
  const docs = new Map(posts.map((p) => [p.path, terms(p)]));
  const frequency = new Map<string, number>();
  for (const words of docs.values()) {
    for (const word of words.keys()) frequency.set(word, (frequency.get(word) ?? 0) + 1);
  }
  for (const words of docs.values()) {
    let squares = 0;
    for (const [word, weight] of words) {
      const count = frequency.get(word)!;
      if (count > Math.max(3, posts.length * 0.2)) {
        words.delete(word);
        continue;
      }
      const score = weight * (1 + Math.log((posts.length + 1) / (count + 1)));
      words.set(word, score);
      squares += score * score;
    }
    const length = Math.sqrt(squares);
    for (const [word, score] of words) words.set(word, score / length);
  }
  return docs;
}

function similarity(a: Map<string, number>, b: Map<string, number>) {
  let score = 0;
  let matches = 0;
  for (const [word, weight] of a) {
    const other = b.get(word);
    if (other) {
      score += weight * other;
      matches++;
    }
  }
  // A single shared name or topic is too little evidence.
  return matches >= 2 ? score : 0;
}

// The caller passes listed, published posts only. Every link, including a
// hard-coded one, is resolved against this allowlist before it can be shown.
export function buildRelatedIndex(posts: ReadingSource[], paths: string[][]) {
  const listed = new Set(posts.map((post) => post.path));
  const docs = vectors(posts);
  const edges = new Map<string, Map<string, number>>();
  function connect(from: string, to: string, strength: number) {
    if (from === to || !listed.has(from) || !listed.has(to)) return;
    if (!edges.has(from)) edges.set(from, new Map());
    const row = edges.get(from)!;
    row.set(to, Math.max(row.get(to) ?? 0, strength));
  }

  // Direct citations > adjacent chapters > backlinks > nearby chapters >
  // inverse hand-picked links. Text similarity (0..1) breaks ties within a tier.
  for (const path of paths) {
    path.forEach((from, i) => path.forEach((to, j) => {
      const distance = Math.abs(i - j);
      if (distance === 1 || distance === 2) connect(from, to, 3 / distance);
    }));
  }
  for (const post of posts) {
    for (const link of post.links) {
      connect(post.path, link, 4);
      connect(link, post.path, 2);
    }
    for (const href of post.related) connect(href.split("#")[0], post.path, 1);
  }

  const result = new Map<string, string[]>();
  for (const post of posts) {
    if (post.related.length) {
      const seen = new Set([post.path]);
      // Keep the exact order and fragment specified by the author.
      result.set(post.path, post.related.filter((href) => {
        const path = href.split("#")[0];
        if (seen.has(path) || !listed.has(path)) return false;
        seen.add(path);
        return true;
      }));
      continue;
    }
    const scored = [];
    for (const candidate of posts) {
      if (post.path === candidate.path) continue;
      const evidence = edges.get(post.path)?.get(candidate.path) ?? 0;
      const score = evidence + similarity(docs.get(post.path)!, docs.get(candidate.path)!);
      if (score >= MIN_SIMILARITY) scored.push({ path: candidate.path, score });
    }
    // Stable sort keeps the existing newest-first order only for true ties.
    result.set(post.path, scored.sort((a, b) => b.score - a.score).slice(0, 3).map((c) => c.path));
  }
  return result;
}
