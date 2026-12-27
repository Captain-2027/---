// Builds the demo page into dist/.
//   node src/pipeline/build.ts            index.html and the files it fetches
//   node src/pipeline/build.ts --serve    the same, then serves it on http://localhost:4173 and rebuilds the page on change
//   node src/pipeline/build.ts --single   also dist/single.html: everything in one file, which opens without a server
//   node src/pipeline/build.ts --site     also dist/site/: the public copy, for any web server (--site=https://… when it moves)
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, watch, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { CACHE, ROOT, has, json, sources, templates } from "./files.ts";
import { CMAPS } from "./pdf.ts";
import type { Analysis } from "../core/assemble.ts";
import type { Page } from "../core/types.ts";
import { frame } from "../core/frame.ts";
import { shortZh } from "../core/names.ts";
import { taskPrompt } from "../core/prompts.ts";
import { pick, TASKS } from "../core/select.ts";
import { cost } from "../core/price.ts";

const DIST = join(ROOT, "dist"), APP = join(ROOT, "src", "app");
const out = (p: string) => { const f = join(DIST, p); mkdirSync(join(f, ".."), { recursive: true }); return f; };
const put = (p: string, x: unknown) => writeFileSync(out(p), typeof x === "string" ? x : JSON.stringify(x));
const py = (...a: string[]) => execFileSync("python3", ["-I", join(ROOT, "src", "pipeline", "pages.py"), ...a]);
const r1 = (n: number) => Math.round(n * 10) / 10;
/** The size of a page, its printed area and where it can be cut. */
const info = (p: Page) => { const g = frame(p); return [r1(p.w), r1(p.h), g.x0, g.x1, g.cuts]; };
/** What to draw: the page and how far to turn it. */
const drawn = (p: Page) => (p.turn ? `${p.n}:${p.turn}` : `${p.n}`);

/** Data, page images, page text and the PDF of each sample. */
function samples() {
  const cards = [];
  const tpl = templates();
  for (const s of sources()) {
    const d = join(CACHE, s.code), A: Analysis = json(join(d, "analysis.json")), f = json(join(d, "filing.json")) as { pages: Page[]; names: any[] };
    const qa = (json(join(d, "qa.json")) as any[]).map((x) => {
      const reply = (r: any) => r && { a: r.a, at: Object.fromEntries(r.cites.map((c: any) => [c.n, A.cites.push({ p: c.p, q: c.q, boxes: c.boxes }) - 1])) };
      return { q: x.q, zh: reply(x.zh), en: reply(x.en) };
    });
    const cited = [...new Set(A.cites.map((c) => c.p))].sort((a, b) => a - b), pdf = join(d, "prospectus.pdf");
    const shown = Object.fromEntries(cited.map((n) => [n, info(f.pages[n - 1])]));
    put(`data/${s.code}.json`, { A, qa, info: shown });
    put(`text/${s.code}.json`, { names: f.names, pages: f.pages.map((p) => [p.label, r1(p.w), r1(p.h), p.items.flatMap((i) => [i.s, r1(i.x), r1(i.y), r1(i.w), r1(i.h)])]) });
    const pages = join(DIST, "pages", s.code);
    mkdirSync(pages, { recursive: true });
    for (const x of readdirSync(pages)) if (!shown[parseInt(x)]) rmSync(join(pages, x));
    py(pdf, pages, ...cited.map((n) => drawn(f.pages[n - 1])));
    out(`covers/${s.code}.webp`);
    py("--cover", pdf, join(DIST, "covers", `${s.code}.webp`));
    copyFileSync(pdf, out(`pdf/${s.code}.pdf`));
    const chars = TASKS.reduce((n, t) => n + taskPrompt(tpl, t, pick(t, f.pages, A.filing.chapters).pages, "zh", f.names).length, 0);
    cards.push({ code: s.code, short: s.short, line: A.raw.profile?.kind ?? {}, pages: f.pages.length, chapters: A.filing.chapters.length, cost: cost(chars) });
    console.log(`${s.code} ${s.short.en}: ${A.cites.length} references on ${cited.length} pages, about US$${cost(chars).toFixed(2)}`);
  }
  return cards;
}

/** The investor index with the names of the filings, and the character maps pdf.js needs for Chinese text. */
function shared() {
  const ix = json(join(ROOT, "data", "investors.json")), list = json(join(ROOT, "data", "filings.json")) as any[], mine = new Map(sources().map((s) => [s.code, s]));
  const names = Object.fromEntries(list.map((f) => { const s = mine.get(f.code); return [f.code, { en: s?.short.en ?? f.name, zh: s?.short.zh ?? (f.zh ? shortZh(f.zh) : undefined), url: f.url, ...(s ? { sample: true } : {}) }]; }));
  put("investors.json", { filings: ix.filings, investors: ix.investors, names });
  const maps = ["Adobe-CNS1-UCS2", "Adobe-GB1-UCS2", "Adobe-Japan1-UCS2", "Adobe-Korea1-UCS2", "UniCNS-UCS2-H", "UniCNS-UCS2-V", "UniGB-UCS2-H", "UniGB-UCS2-V"];
  put("cmaps.json", Object.fromEntries(maps.map((m) => [m, readFileSync(join(CMAPS, `${m}.bcmap`)).toString("base64")])));
}

const FONTS = "https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;500;700;900&family=Noto+Serif+SC:wght@400;600;700&family=STIX+Two+Text:wght@400..700&display=swap";
const ABOUT = "A reading tool for Hong Kong IPO prospectuses, in Chinese and English. A person opens a sample or adds a PDF and gets six short answers: what the company is, how it earns, how well, what to watch, its rivals, and where the money goes and who invests. Every figure can be clicked to see it marked on the page of the filing; questions get answers with page numbers. White paper, black ink and one yellow highlighter. Also: 招股书分析助手, IPO research assistant, prospectus reader.";
async function page(cards: unknown[], site = false) {
  const js = await build({ entryPoints: [join(APP, "main.tsx")], bundle: true, minify: true, write: false, format: "iife", target: "es2022", jsx: "automatic", loader: { ".md": "text" }, define: { __SAMPLES__: JSON.stringify(cards), __SITE__: `${site}`, "process.env.NODE_ENV": '"production"' }, legalComments: "none", charset: "utf8" });
  const css = await build({ entryPoints: [join(APP, "style.css")], minify: true, write: false, charset: "utf8" });
  return {
    js: js.outputFiles[0].text.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--"),
    about: `<title>招股书分析助手</title>\n<meta name="claude:search" content="${ABOUT}">\n<meta name="claude:viewport-fit-sides" content="cover">\n`,
    look: `<link rel="preconnect" href="https://fonts.googleapis.com">\n<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n<link rel="stylesheet" href="${FONTS}">\n<style>${css.outputFiles[0].text}</style>\n`,
  };
}
type Built = Awaited<ReturnType<typeof page>>;
const body = (p: Built, before = "") => `${p.about}${p.look}<main id="app"></main>\n${before}<script>${p.js}</script>\n`;
/** Outside claude.ai the fonts may come late or never: the page does not wait for them. */
const patient = (look: string) => look.replace(/<link rel="stylesheet" href="([^"]+)">/, `<link rel="stylesheet" href="$1" media="print" onload="this.media='all'">`);
const hint = (first: string, then: string) => `<p style="font:18px/1.8 system-ui;padding:24px">${first}<br>${then}</p>`;
/** What the host adds around the page. Only for looking at it here. */
const shell = (x: string) => `<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><style>:root{color-scheme:light}body{margin:0;font:14px system-ui}img{max-width:100%}[hidden]{display:none!important}</style></head><body>${x}</body></html>`;

const cards = process.argv.includes("--page") ? json(join(DIST, "cards.json")) : samples();
if (!process.argv.includes("--page")) { shared(); put("cards.json", cards); }
const write = async () => { const p = await page(cards); put("index.html", body(p)); return p; };
const p = await write();
const size = (d: string): number => readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? size(join(d, e.name)) : statSync(join(d, e.name)).size), 0);
console.log(`dist: page ${Math.round(statSync(join(DIST, "index.html")).size / 1024)} KB, all ${(size(DIST) / 1048576).toFixed(1)} MB`);

if (process.argv.includes("--single")) {
  const type: Record<string, string> = { ".webp": "image/webp" }, files: Record<string, string> = {};
  for (const top of ["data", "pages", "covers"]) for (const e of readdirSync(join(DIST, top), { recursive: true, withFileTypes: true })) if (e.isFile()) {
    const f = join(e.parentPath, e.name), k = f.slice(DIST.length + 1);
    files[k] = type[extname(f)] ? `data:${type[extname(f)]};base64,${readFileSync(f).toString("base64")}` : readFileSync(f, "utf8");
  }
  for (const f of ["investors.json", "cmaps.json"]) files[f] = readFileSync(join(DIST, f), "utf8");
  // opened in a mail or chat app, perhaps, where scripts do not run
  const help = `<noscript>${hint("请把这个文件存到电脑上，用 Chrome、Edge 或 Safari 打开。", "Save this file to a computer and open it in Chrome, Edge or Safari.")}</noscript>\n`;
  put("single.html", shell(body({ ...p, look: patient(p.look) + help }, `<script>window.__FILES__=${JSON.stringify(files).replace(/</g, "\\u003c")}</script>\n`)));
  console.log(`dist/single.html: ${(statSync(join(DIST, "single.html")).size / 1048576).toFixed(1)} MB`);
}

const flag = process.argv.find((a) => /^--site(=|$)/.test(a));
if (flag) await site(flag.slice(7) || "https://captain-2027.github.io/prospectus-assistant/");

/**
 * The public copy. It holds the samples, the pages their answers refer to and the first page of every chapter, so that each
 * button leads somewhere. The filings themselves are not in it: for any other page it links to the PDF at the exchange.
 * It opens in English, and so does what a chat app shows of the link.
 */
async function site(at: string) {
  const to = join(DIST, "site");
  // pictures take the time, so those of the last build are used again
  mkdirSync(to, { recursive: true });
  for (const x of readdirSync(to)) if (x !== "pages") rmSync(join(to, x), { recursive: true });
  for (const { code } of cards) {
    const book = json(join(DIST, "data", `${code}.json`)), f = json(join(CACHE, code, "filing.json")) as { pages: Page[] };
    const more = [...new Set<number>([1, ...book.A.filing.chapters.map((c: { from: number }) => c.from)])].filter((n) => !book.info[n]);
    for (const n of more) book.info[n] = info(f.pages[n - 1]);
    put(`site/data/${code}.json`, book);
    cpSync(join(DIST, "pages", code), join(to, "pages", code), { recursive: true });
    for (const x of readdirSync(join(to, "pages", code))) if (!book.info[parseInt(x)]) rmSync(join(to, "pages", code, x));
    py(join(CACHE, code, "prospectus.pdf"), join(to, "pages", code), ...more.map((n) => drawn(f.pages[n - 1])));
    console.log(`site ${code}: ${Object.keys(book.info).length} of ${f.pages.length} pages`);
  }
  cpSync(join(DIST, "covers"), join(to, "covers"), { recursive: true });
  copyFileSync(join(DIST, "investors.json"), join(to, "investors.json"));
  copyFileSync(join(APP, "preview.png"), join(to, "preview.png"));
  put("site/.nojekyll", "");
  const p = await page(cards, true), name = "Prospectus Assistant", what = "Six answers from a Hong Kong prospectus of 400-plus pages. Click any figure to see it on its page. Public demo with three samples, in English and Chinese.";
  const icon = encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path fill="#121211" d="M0 0h32v32H0z"/><path fill="#f3ff1f" d="m5 13 22-3v10L5 22z"/></svg>');
  put("site/index.html", `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${name}</title>
<meta name="description" content="${what}">
<meta name="robots" content="noindex">
<meta property="og:type" content="website"><meta property="og:url" content="${at}"><meta property="og:title" content="${name}"><meta property="og:description" content="${what}">
<meta property="og:image" content="${at}preview.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="data:image/svg+xml,${icon}">
<style>body{margin:0}img{max-width:100%}[hidden]{display:none!important}</style>
${patient(p.look)}</head><body><main id="app"></main>
<noscript>${hint("This page needs JavaScript.", "这个网页要用到 JavaScript，请打开后再看。")}</noscript>
<script>onerror=function(){var a=document.getElementById("app");if(!a.firstChild)a.innerHTML=${JSON.stringify(hint("This browser is too old for the page. Please use a recent Chrome, Edge or Safari.", "这个浏览器太旧，打不开这个网页。请用新版的 Chrome、Edge 或 Safari。"))}}</script>
<script>${p.js}</script></body></html>
`);
  console.log(`dist/site: ${(size(to) / 1048576).toFixed(1)} MB for ${at}`);
}

if (process.argv.includes("--serve")) {
  const TYPE: Record<string, string> = { ".html": "text/html; charset=utf-8", ".json": "application/json", ".webp": "image/webp", ".pdf": "application/pdf" };
  createServer((q, s) => {
    const name = decodeURIComponent(new URL(q.url!, "http://x").pathname).replace(/^\/$/, "/index.html"), f = join(DIST, name);
    if (!f.startsWith(DIST) || !has(f)) { s.writeHead(404).end(); return; }
    s.writeHead(200, { "content-type": TYPE[extname(f)] ?? "application/octet-stream", "cache-control": "no-store" }).end(name === "/index.html" ? shell(readFileSync(f, "utf8")) : readFileSync(f));
  }).listen(4173, () => console.log("http://localhost:4173"));
  let t: NodeJS.Timeout;
  for (const d of [APP, join(ROOT, "src", "core"), join(ROOT, "prompts")]) watch(d, { recursive: true }, () => { clearTimeout(t); t = setTimeout(() => write().then(() => console.log("rebuilt"), (e) => console.error(String(e.message))), 120); });
}
