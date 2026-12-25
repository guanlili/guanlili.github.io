#!/usr/bin/env node
/**
 * 把照片压好、直传到腾讯云 COS，并打印可直接写进 markdown 的公网地址。
 *
 * 用法：
 *   node scripts/upload-photo.mjs --prefix footprints/dalian/ 01-zhangqiao.webp
 *   node scripts/upload-photo.mjs --prefix footprints/dalian/ ~/Pictures/IMG_0001.jpg
 *   node scripts/upload-photo.mjs --prefix blog/<slug>/ --max-edge 0 photo.webp   # 已压好，只传
 *   node scripts/upload-photo.mjs --prefix footprints/dalian/ --dry-run a.jpg     # 只压不上传
 *
 * 默认：长边 2400、WebP q82、去掉 EXIF/GPS。
 *
 * 凭据从本机 PicGo 配置里的 COS 项读取（`~/Library/Application Support/picgo/data.json`
 * 的 `picBed.tcyun`），密钥不进仓库、不打印、不写进任何提交。
 */
import { createHash, createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, extname, join } from "node:path";

const HOST = "blog-1258476669.cos.ap-beijing.myqcloud.com";
const BUCKET = "blog-1258476669";
const PICGO_CONFIG = join(homedir(), "Library/Application Support/picgo/data.json");

function fail(message) {
  console.error(`✗ ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const options = { prefix: "", maxEdge: 2400, quality: 82, dryRun: false, files: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--prefix") options.prefix = argv[++i] ?? fail("--prefix 缺少值");
    else if (arg === "--max-edge") options.maxEdge = Number(argv[++i]);
    else if (arg === "--quality") options.quality = Number(argv[++i]);
    else if (arg === "--dry-run") options.dryRun = true;
    else if (arg.startsWith("--")) fail(`未知参数 ${arg}`);
    else options.files.push(arg);
  }
  if (!options.files.length) fail("没有给文件。用法见文件头注释。");
  if (options.prefix) options.prefix = options.prefix.replace(/^\/+|\/+$/g, "") + "/";
  if (!Number.isFinite(options.maxEdge)) fail("--max-edge 必须是数字（0 表示不压缩）");
  if (!Number.isFinite(options.quality) || options.quality < 1 || options.quality > 100)
    fail("--quality 必须在 1–100 之间");
  return options;
}

function credentials() {
  if (!existsSync(PICGO_CONFIG)) fail(`找不到 PicGo 配置：${PICGO_CONFIG}`);
  const config = JSON.parse(readFileSync(PICGO_CONFIG, "utf8"));
  const cos = config?.picBed?.tcyun;
  if (!cos?.secretId || !cos?.secretKey) fail("PicGo 配置里没有 COS 凭据（picBed.tcyun）");
  return { secretId: cos.secretId, secretKey: cos.secretKey };
}

function hmacSha1(key, value) {
  return createHmac("sha1", key).update(value).digest("hex");
}

function sha1(value) {
  return createHash("sha1").update(value).digest("hex");
}

function signatureHeaders(key, { secretId, secretKey }) {
  const now = Math.floor(Date.now() / 1000);
  const keyTime = `${now - 60};${now + 900}`;
  const httpString = `put\n/${key}\n\nhost=${HOST}\n`;
  const stringToSign = `sha1\n${keyTime}\n${sha1(httpString)}\n`;
  const signature = hmacSha1(hmacSha1(secretKey, keyTime), stringToSign);
  return {
    Authorization: [
      "q-sign-algorithm=sha1",
      `q-ak=${secretId}`,
      `q-sign-time=${keyTime}`,
      `q-key-time=${keyTime}`,
      "q-header-list=host",
      "q-url-param-list=",
      `q-signature=${signature}`,
    ].join("&"),
    Host: HOST,
  };
}

function compressed(source, options, workDir) {
  const extension = extname(source).toLowerCase();
  if (options.maxEdge === 0 || extension === ".webp") return source;
  const resized = join(workDir, `${basename(source, extname(source))}.png`);
  const target = join(workDir, `${basename(source, extname(source))}.webp`);
  execFileSync("sips", ["-Z", String(options.maxEdge), source, "--out", resized], {
    stdio: "ignore",
  });
  execFileSync(
    "cwebp",
    ["-q", String(options.quality), "-m", "6", "-metadata", "none", resized, "-o", target],
    { stdio: "ignore" },
  );
  return target;
}

async function upload(file, key, options, secrets) {
  const body = readFileSync(file);
  const response = await fetch(`https://${HOST}/${key}`, {
    method: "PUT",
    headers: { ...signatureHeaders(key, secrets), "Content-Type": "image/webp" },
    body,
  });
  if (!response.ok) fail(`上传失败 ${response.status}：${key}（${(await response.text()).slice(0, 120)}）`);
  return { url: `https://${HOST}/${key}`, bytes: body.length };
}

const options = parseArgs(process.argv.slice(2));
const secrets = options.dryRun ? null : credentials();
const workDir = mkdtempSync(join(tmpdir(), "cos-upload-"));

try {
  const results = [];
  for (const source of options.files) {
    if (!existsSync(source)) fail(`文件不存在：${source}`);
    const prepared = compressed(source, options, workDir);
    const originalKb = Math.round(statSync(source).size / 1024);
    const readyKb = Math.round(statSync(prepared).size / 1024);
    const name = `${basename(prepared, extname(prepared))}.webp`;
    const key = `${options.prefix}${name}`;

    if (/\s/.test(key)) fail(`对象名里不要有空格：${key}`);
    if (!/^[\x20-\x7e]+$/.test(key)) fail(`对象名只允许 ASCII（不用中文名）：${key}`);

    if (options.dryRun) {
      console.log(`· ${name}  ${originalKb}KB → ${readyKb}KB（dry-run，未上传）`);
      continue;
    }
    const result = await upload(prepared, key, options, secrets);
    results.push(result);
    console.log(`✓ ${name}  ${originalKb}KB → ${readyKb}KB  ${result.url}`);
  }

  if (options.dryRun) mkdirSync(workDir, { recursive: true });
  if (results.length) {
    console.log(`\n共 ${results.length} 张，合计 ${Math.round(results.reduce((sum, r) => sum + r.bytes, 0) / 1024)}KB`);
  }
} finally {
  rmSync(workDir, { recursive: true, force: true });
}
