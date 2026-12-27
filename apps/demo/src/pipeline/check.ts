// node src/pipeline/check.ts [code...] [--from=<folder>]
// Checks answers against the pages: the samples in data/answers/<code>, trials on other filings in data/trials/<code>, or
// replies in .cache/<code>/<folder>.
// Prints what fails and writes .cache/<code>/analysis.json, which the build reads (analysis.<folder>.json for a folder).
// A star marks a ratio we calculated because the filing does not print it.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { ANSWERS, CACHE, TRIALS, chosen, json, has } from "./files.ts";
import { SCHEMA, problems } from "../core/schema.ts";
import { TASKS } from "../core/select.ts";
import { assemble } from "../core/assemble.ts";
import { ratios, flags } from "../core/metrics.ts";
import { addZh } from "../core/names.ts";

const args = process.argv.slice(2);
const sub = args.find((a) => a.startsWith("--from="))?.slice(7);
const want = args.filter((a) => !a.startsWith("--"));
for (const s of chosen(want)) {
  const d = join(CACHE, s.code);
  const f = json(join(d, "filing.json"));
  const raw: any = {};
  console.log(`\n== ${s.code} ${s.short.en}`);
  for (const t of TASKS) {
    const p = join(sub ? join(d, sub) : has(join(ANSWERS, s.code)) ? join(ANSWERS, s.code) : join(TRIALS, s.code), `${t}.json`);
    if (!has(p)) { console.log(`  ${t}: no reply`); continue; }
    try { raw[t] = json(p); } catch (e) { console.log(`  ${t}: not JSON: ${(e as Error).message}`); continue; }
    const bad = problems(raw[t], SCHEMA[t]);
    if (bad.length) console.log(`  ${t}: ${bad.join("; ")}`);
  }
  const a = assemble(raw, f.pages, { code: s.code, name: s.name, short: s.short, url: s.url, published: s.published, pages: f.pages.length, labels: f.pages.map((p: any) => p.label), chapters: f.chapters });
  addZh(a.raw.deal, f.names);
  console.log(`  proven ${a.cites.length}, page corrected ${a.moved}, not found ${a.dropped.length}`);
  for (const x of a.dropped) console.log(`   - ${x.what} p${x.p}: ${x.q.slice(0, 150)}`);
  const bad = a.checks.filter((c) => !c.ok);
  console.log(`  sums ${a.checks.length - bad.length}/${a.checks.length}`, bad.map((c) => `${c.key} ${c.period ?? ""} ${c.detail}`).join("; "));
  if (raw.statements) for (const r of ratios(a.raw.statements!)) console.log(`   ${r.key.padEnd(16)}`, r.points.map((v) => (v.value === null ? "·" : v.value + (r.unit === "%" ? "%" : "") + (v.printed ? "" : "*"))).join("  "));
  for (const x of flags(a.raw)) console.log(`   [${x.level}] ${x.key}`, x.points.map((v) => `${v.period}:${v.value}`).join(" "));
  writeFileSync(join(d, sub ? `analysis.${sub}.json` : "analysis.json"), JSON.stringify(a));
}
