// The investor index: every cornerstone investor in the filings listed in data/filings.json.
//   node src/pipeline/investors.ts prompts   writes .cache/index/<code>.txt, one prompt for each cornerstone chapter
//   node src/pipeline/investors.ts names     adds the Chinese company name to data/filings.json
//   node src/pipeline/investors.ts build     checks the replies in .cache/index/<code>.json and writes data/investors.json
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { openPdf } from "./pdf.ts";
import { ANSWERS, ROOT, templates, dir, has, json } from "./files.ts";
import { readMarks, readPage } from "../core/read.ts";
import { toChapters } from "../core/chapters.ts";
import { taskPrompt } from "../core/prompts.ts";
import { readNames, zhName, type Name } from "../core/names.ts";
import { simplified } from "../core/simplified.ts";
import type { Page } from "../core/types.ts";
import type { Raw } from "../core/schema.ts";
import { findRow } from "../core/locate.ts";
import { match, nextId, type Investor } from "../core/entity.ts";
import { cover } from "../core/cover.ts";

type Listed = { code: string; name: string; zh?: string; published: string; pages: number; url: string; sha256: string };
const list: Listed[] = json(join(ROOT, "data", "filings.json"));
const out = dir("index");

async function prompts() {
  const tpl = templates();
  for (const f of list) {
    const pdf = join(dir(f.code), "prospectus.pdf");
    if (!has(pdf)) execFileSync("curl", ["-sSf", "-m", "300", "--retry", "3", "-o", pdf, f.url]);
    if (createHash("sha256").update(readFileSync(pdf)).digest("hex") !== f.sha256) throw new Error(`${f.code}: the file changed`);
    const doc = await openPdf(pdf);
    const chapters = toChapters(await readMarks(doc), doc.numPages);
    const ch = chapters.filter((c) => c.key === "cornerstone");
    if (!ch.length) { console.log(`${f.code} ${f.name}: no cornerstone chapter`); continue; }
    const pages: Page[] = [];
    for (const c of ch) for (let n = c.from; n <= c.to; n++) pages.push(await readPage(doc, n));
    const names = readNames(pages, chapters);
    const text = taskPrompt(tpl, "investors", pages, "both", names);
    writeFileSync(join(out, `${f.code}.txt`), text);
    writeFileSync(join(out, `${f.code}.pages.json`), JSON.stringify(pages));
    writeFileSync(join(out, `${f.code}.names.json`), JSON.stringify(names));
    console.log(`${f.code} ${f.name}: ${pages.length} pages, ${Math.round(text.length / 1000)}K characters`);
  }
}

if (process.argv[2] === "prompts") await prompts();

/** The Chinese legal name from the cover, or from the definitions when the cover shows it only as a picture. */
async function companies() {
  for (const f of list) {
    const doc = await openPdf(join(dir(f.code), "prospectus.pdf"));
    const pages: Page[] = [];
    for (let n = 1; n <= 5; n++) pages.push(await readPage(doc, n));
    const c = cover(pages);
    if (c.code !== f.code) throw new Error(`${f.code}: the cover says ${c.code}`);
    let zh = c.zh;
    if (!zh && c.name) {
      const chapters = toChapters(await readMarks(doc), doc.numPages), more: Page[] = [];
      for (const k of chapters.filter((x) => ["definitions", "summary", "history", "corporate"].includes(x.key))) for (let n = k.from; n <= k.to; n++) more.push(await readPage(doc, n));
      zh = zhName(readNames(more, chapters), c.name);
    }
    f.zh = zh ? simplified(zh) : undefined;
    console.log(`${f.code} ${c.name} | ${f.zh ?? "no Chinese name found"}`);
    doc.destroy();
  }
  writeFileSync(join(ROOT, "data", "filings.json"), "[\n" + list.map((f) => " " + JSON.stringify(f)).join(",\n") + "\n]\n");
}
if (process.argv[2] === "names") await companies();

/** Merge the replies into one index. IDs already given in data/investors.json are kept; new entities get the next number. */
function build() {
  const path = join(ROOT, "data", "investors.json");
  const old: Investor[] = has(path) ? json(path).investors : [];
  const index: Investor[] = old.map((x) => ({ ...x, seen: [] }));
  let kept = 0;
  const lost: string[] = [];
  let filings = 0;
  for (const f of list) {
    const mine = [join(ANSWERS, f.code, "deal.json"), join(dir(f.code), "raw", "deal.json"), join(out, `${f.code}.json`)].find(has);
    const pagesFile = join(out, `${f.code}.pages.json`);
    if (!mine || !has(pagesFile)) continue;
    const pages: Page[] = json(pagesFile);
    const names: Name[] = has(join(out, `${f.code}.names.json`)) ? json(join(out, `${f.code}.names.json`)) : [];
    filings++;
    for (const x of json(mine).investors as Raw["deal"]["investors"]) {
      const near = [x.p, x.p + 1, x.p - 1].map((n) => pages.find((p) => p.n === n)).filter(Boolean) as Page[];
      const hit = near.find((p) => findRow(p, x.short, [x.shares, x.pct_offer])?.label);
      if (!hit) { lost.push(`${f.code} ${x.short}: ${x.shares} ${x.pct_offer} p${x.p}`); continue; }
      kept++;
      const zh = zhName(names, x.name);
      const m = match(x.name, x.group, index, zh && simplified(zh)).same;
      const seen = { code: f.code, amount: tidy(x.amount), hkd: x.hkd_million, pct: x.pct_offer && !/%$/.test(x.pct_offer) ? `${x.pct_offer}%` : x.pct_offer, p: hit.n };
      if (m) {
        m.seen.push(seen);
        if (x.name !== m.name && !m.also.includes(x.name)) m.also.push(x.name);
        m.group ??= x.group;
        m.zh ??= zh && simplified(zh);
      } else index.push({ id: nextId(index), name: x.name, zh: zh && simplified(zh), also: [], group: x.group, seen: [seen] });
    }
  }
  const text = JSON.stringify({ filings: list.length, with_cornerstone: filings, investors: index }, null, 1).replace(/\n {4,}/g, " ").replace(/\n {3}([\]}])/g, " $1");
  writeFileSync(path, text + "\n");
  for (const l of lost) console.log(`not found on the page: ${l}`);
  const multi = index.filter((x) => x.seen.length > 1);
  console.log(`${filings} filings, ${kept} investments proven, ${lost.length} not; ${index.length} entities, ${multi.length} in more than one filing`);
  for (const x of multi) console.log(`  ${x.id} ${x.name}: ${x.seen.map((s) => s.code).join(", ")}`);
}

/** "US$9,500,000" → "US$9.5 million", so amounts read alike across filings. */
function tidy(a: string): string {
  const m = a.replace(/^USD ?/, "US$").match(/^(US\$|HK\$|RMB)([\d,]+)(\.\d+)?$/);
  if (!m || +m[2].replace(/,/g, "") < 1e5) return a.replace(/^USD ?/, "US$");
  return `${m[1]}${+(+(m[2].replace(/,/g, "") + (m[3] ?? "")) / 1e6).toFixed(2)} million`;
}

if (process.argv[2] === "build") build();
