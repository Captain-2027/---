// Builds the demo page into dist/.
//   node src/pipeline/build.ts            index.html and the files it fetches
//   node src/pipeline/build.ts --serve    the same, then serves it on http://localhost:4173 and rebuilds the page on change
//   node src/pipeline/build.ts --single   also dist/single.html: everything in one file, which opens without a server
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, watch, writeFileSync } from "node:fs";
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
    const info = Object.fromEntries(cited.map((n) => { const p = f.pages[n - 1], g = frame(p); return [n, [r1(p.w), r1(p.h), g.x0, g.x1, g.cuts]]; }));
    put(`data/${s.code}.json`, { A, qa, info });
    put(`text/${s.code}.json`, { names: f.names, pages: f.pages.map((p) => [p.label, r1(p.w), r1(p.h), p.items.flatMap((i) => [i.s, r1(i.x), r1(i.y), r1(i.w), r1(i.h)])]) });
    const pages = join(DIST, "pages", s.code);
    mkdirSync(pages, { recursive: true });
    for (const x of readdirSync(pages)) if (!info[parseInt(x)]) rmSync(join(pages, x));
    py(pdf, pages, ...cited.map((n) => { const t = f.pages[n - 1].turn; return t ? `${n}:${t}` : `${n}`; }));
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
async function page(cards: unknown[]) {
  const js = await build({ entryPoints: [join(APP, "main.tsx")], bundle: true, minify: true, write: false, format: "iife", target: "es2022", jsx: "automatic", loader: { ".md": "text" }, define: { __SAMPLES__: JSON.stringify(cards), "process.env.NODE_ENV": '"production"' }, legalComments: "none", charset: "utf8" });
  const css = await build({ entryPoints: [join(APP, "style.css")], minify: true, write: false, charset: "utf8" });
  return {
    js: js.outputFiles[0].text.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--"),
    head: `<title>招股书分析助手</title>\n<meta name="claude:search" content="${ABOUT}">\n<meta name="claude:viewport-fit-sides" content="cover">\n<link rel="preconnect" href="https://fonts.googleapis.com">\n<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n<link rel="stylesheet" href="${FONTS}">\n<style>${css.outputFiles[0].text}</style>\n`,
  };
}
const body = (p: { head: string; js: string }, before = "") => `${p.head}<main id="app"></main>\n${before}<script>${p.js}</script>\n`;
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
  // opened from a disk, perhaps without a network or in a mail or chat app: the fonts may come late, and without scripts it says what to do
  const head = p.head.replace(/<link rel="stylesheet" href="([^"]+)">/, `<link rel="stylesheet" href="$1" media="print" onload="this.media='all'">`);
  const help = `<noscript><p style="font:18px/1.8 system-ui;padding:24px">请把这个文件存到电脑上，用 Chrome、Edge 或 Safari 打开。<br>Save this file to a computer and open it in Chrome, Edge or Safari.</p></noscript>\n`;
  put("single.html", shell(body({ ...p, head: head + help }, `<script>window.__FILES__=${JSON.stringify(files).replace(/</g, "\\u003c")}</script>\n`)));
  console.log(`dist/single.html: ${(statSync(join(DIST, "single.html")).size / 1048576).toFixed(1)} MB`);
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
