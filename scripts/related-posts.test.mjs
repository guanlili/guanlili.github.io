import assert from "node:assert/strict";
import test from "node:test";
import { articleLinks, buildRelatedIndex } from "../src/lib/related-posts.ts";
import { readingPaths } from "../src/data/reading-paths.ts";
import { contentRoutes } from "./content-utils.mjs";

function post(path, fields = {}) {
  return { path, title: "", tags: [], related: [], text: "", links: [], ...fields };
}

test("manual order and fragments survive, without duplicates, self-links or hidden targets", () => {
  const posts = [
    post("/a/", { related: ["/c/#第一节", "/a/", "/b/", "/c/", "/hidden/", "/d/", "/e/"] }),
    ...["/b/", "/c/", "/d/", "/e/"].map((path) => post(path)),
  ];
  const result = buildRelatedIndex(posts, [["/hidden/", "/a/", "/b/"]]);
  assert.deepEqual(result.get("/a/"), ["/c/#第一节", "/b/", "/d/", "/e/"]);
  assert.deepEqual(result.get("/c/"), ["/a/"]);
  assert.ok(!result.has("/hidden/"));
});

test("a shared label or a single matching term cannot fill an empty slot", () => {
  const result = buildRelatedIndex([
    post("a", { tags: ["AI", "产品设计"], title: "推理部署" }),
    post("b", { tags: ["AI", "产品设计"], title: "恋爱交友" }),
    post("c", { tags: ["AI"], title: "推理" }),
  ], []);
  assert.deepEqual(result.get("a"), []);
});

test("a post with no shared tags or editorial hints can find an earlier technical follow-up", () => {
  const result = buildRelatedIndex([
    post("new", { title: "系统监控", tags: ["AI"] }),
    post("source", { title: "ComfyUI 视频", text: "FastAPI workflow", tags: ["AI"] }),
    post("older", { title: "comfyui workflow", description: "FastAPI 视频", tags: ["Python"] }),
  ], []);
  assert.deepEqual(result.get("source"), ["older"]);
});

test("citations and nearby chapters work across years and cap automatic results at three", () => {
  const posts = [post("later"), post("past"), post("origin"), post("middle", { links: ["cited"] }), post("cited")];
  const result = buildRelatedIndex(posts, [["origin", "past", "middle", "later"]]);
  assert.deepEqual(result.get("middle"), ["cited", "later", "past"]);
  assert.deepEqual(result.get("cited"), ["middle"]);
  assert.deepEqual(result.get("origin"), ["past", "middle"]);
});

test("extract canonical on-site citations, ignoring foreign links and code examples", () => {
  const md = [
    "[正文](/2023/02/14/%E4%B9%A6/#段落)",
    "[同文](https://lilipear.com/2023/02/14/书/)",
    '<a href="https://guanlili.github.io/2026/12/20/local-ai/">后续</a>',
    "[外链](https://example.org/2025/12/01/external/)",
    "[坏链接](/2026/01/01/%E1/)",
    "```md\n[示例](/2025/05/05/example/)\n```",
  ];
  assert.deepEqual(articleLinks(md.join("\n")), ["/2023/02/14/书/", "/2026/12/20/local-ai/"]);
});

test("reading paths contain distinct canonical blog URLs", async () => {
  const routes = await contentRoutes();
  for (const [name, paths] of Object.entries(readingPaths)) {
    assert.ok(paths.length > 1 && new Set(paths).size === paths.length, name);
    for (const path of paths) assert.ok(routes.has(path), name + " " + path);
  }
});
