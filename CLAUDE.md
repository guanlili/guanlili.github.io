# CLAUDE.md — guanlili.github.io

个人博客 + 作品集站点。Astro v7（静态生成），内容是 Markdown，`master` 分支即生产；`master` 一更新，GitHub Actions 的 build + deploy 自动跑。**合并 = 上线。**

## 常用命令

- `npm run dev` — 本地预览（http://localhost:4321/ ，页面 URL 结尾带斜杠）
- `npm run build` — 构建 + pagefind 搜索索引
- `npm run verify` — 内容检查 + 站内链接检查 + 图片尺寸探测 + astro check + build + dist 检查（提 PR 前跑一遍最稳）

## Git 工作流（重要）

**每个改动一个分支，从 `master` 拉，PR 回 `master`，合完删分支。** 不要再开长期工作分支。

```
git checkout master && git pull
git checkout -b <type>/<描述>
# 改东西，npm run verify 过一遍
git push -u origin <branch>
gh pr create --base master --title "..." --body "..."
# build check 过了再合
gh pr merge <N> --merge          # 用 merge commit，和仓库历史一致
git checkout master && git pull && git branch -d <branch>
```

分支命名：

| 改动 | 命名 |
|---|---|
| 新文章 | `post/<slug>` |
| 新/改作品 | `portfolio/<slug>` |
| 修 bug | `fix/<东西>` |
| 文案/小调整 | `tweak/<东西>` |
| 功能/重构 | `feat\|refactor/<东西>` |

要点：
- 一个 PR = 一个可发布的改动。别把多个无关改动塞进同一个 PR——合并即上线，会顺便把没准备好的东西也发出去。
- 一两个字的笔误可以破例直接在 `master` 改；除此之外都走分支 + PR。
- commit message 用中文 conventional 风格：`feat(blog): …` / `fix(review): …` / `chore: …`。
- 合并用 `--merge`（标准 merge commit），保持和 #2–#9 一致的历史风格。

## 内容规范

写/润色博客前先读 `.cursor/skills/lili-writing-style/SKILL.md`（作者写作风格 + 本仓库落盘约定）。

**博客** — `src/content/blog/<分类>/YYYY-MM-DD-<slug>.md`
- 文件名日期前缀决定 URL：`/:year/:month/:day/:slug/`（月日零填充，结尾斜杠）
- frontmatter：`title` / `date` / `subtitle` / `description` / `cover` / `header-mask` / `tags` / `draft`
- 草稿设 `draft: true`，不会进路由、订阅、搜索、相关文章
- schema 见 `src/content.config.ts`（旧字段如 `layout` 会被忽略）

**作品集** — `src/content/portfolio/<slug>.md`
- frontmatter：`title` / `date` / `summary` / `type` / `role` / `status` / `tags` / `cover` / `impact` / `featured` / `links{github,demo,article}`
- `featured: true` 进首页精选位，控制在 2–3 个，别开太多
- `links.article` 指向站内博客时要带结尾斜杠，如 `/2026/08/11/<slug>/`

## 图片与照片（COS）

所有图片走腾讯云 COS（`blog-1258476669.cos.ap-beijing.myqcloud.com`，bucket `blog-1258476669`，ap-beijing）。仓库里不提交图片文件，页面只引 COS 直链。

### 目录：一个目录放一件事

| 用途 | 路径 | 例 |
|---|---|---|
| 博客正文图 | `blog/<文章 slug>/` | `blog/local-ai-beijing-meetup/01-hall.webp` |
| 足迹照片 | `footprints/<城市 slug>/` | `footprints/dalian/01-zhangqiao.webp` |
| 足迹多次到访 | `footprints/<城市 slug>/<年-月>/` | `footprints/dalian/2026-09/01-zhangqiao.webp` |
| 作品集 | `portfolio/<slug>/` | `portfolio/zhiyin/01-home.webp` |
| 站点公共图 | `assets/` | favicon、默认 og 图 |

- `slug` 直接取对应 md 的文件名，不另起一套名字。
- 一个目录 = 一篇文章 / 一次到访。只有同一城市多次到访、需要分开归档时才加 `2026-09/` 这层。
- 2026-12 之前的老图（`macAir/`、`cos-pictureBed/`、`PictureBed-master-github/img/` 等）**保持原样不搬**，逐张挪动容易造成线上图裂。

### 命名

`<两位序号>-<英文或拼音>[-<补充>].webp`，例 `01-zhangqiao-dawn.webp`、`02-harbour-rocks.webp`

- 序号按页面上的出现顺序，从 `01` 开始。
- 不用中文名（URL 里会被百分号编码，排错时读不出来）。
- 不用相机原文件名（`DSCF3328.jpg`），不用空格；对象名只允许 ASCII，脚本会拦。

### 压好再传

```bash
node scripts/upload-photo.mjs --prefix footprints/dalian/2026-09/ 01-zhangqiao.webp 02-rocks.jpg
```

- 脚本默认：长边 `2400px`、WebP `q82`、`-metadata none` 去掉 EXIF/GPS。实测 12MB 的相机原图 → 200–330KB。
- 凭据读本机 PicGo 配置（`~/Library/Application Support/picgo/data.json` 的 `picBed.tcyun`），不进仓库、不打印。
- 已经自己压好的 WebP 加 `--max-edge 0` 只上传；`--dry-run` 只报压缩体积不上传。

### 写进页面

- 正文：`![一句有信息量的说明](https://<host>/<路径>.webp)`。alt 会进 RSS、无障碍和灯箱说明文字，别写「图片1」。
- 足迹页尾「照片记录」走 `photos[]`：`src` 写完整 URL，`alt` / `caption` 必填。
- 不手写 `srcset`、不加 `?imageSlim`：`src/lib/cos-image.mjs` 会按尺寸缓存自动生成 `?imageMogr2/thumbnail/…` 多档；`?imageSlim` 对已经压好的 WebP 完全无效（实测前后字节数一致）。

### 加完图之后

`rm -rf node_modules/.astro && npm run verify`

Astro 会缓存 markdown 的转换结果，不清掉的话新图的 `img-wide` / `img-tall` / `img-square` 比例类不会出现（竖图限高就失效）。`verify` 里的 preheat 会把新尺寸写进 `.image-dimensions.json`，srcset 才有档位。

正文照片的显示规则：横图撑满列宽、竖图限高 `620px` 按比例给宽、点开进满屏灯箱，再单击放大 2 倍看细节。

## 不要做

- 不要在 `master` 上直接做大改动（走分支 + PR）。
- 不要追踪 `.obsidian/`（已从仓库移除；Obsidian 的 workspace 等状态文件不进 git，否则会反复挡住 pull）。
- 不要开新的长期工作分支——迁移已完成，`master` 就是唯一的长期分支。
