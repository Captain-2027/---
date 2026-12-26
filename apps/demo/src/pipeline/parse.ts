// node src/pipeline/parse.ts [code...]
// Downloads the samples, or the filings of data/filings.json given by code (checked by sha256), reads them with pdf.js and
// writes the six prompts to .cache/<code>/prompts.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { openPdf } from "./pdf.ts";
import { chosen, templates, dir, has } from "./files.ts";
import { readFiling } from "../core/read.ts";
import { missing } from "../core/chapters.ts";
import { pick, TASKS } from "../core/select.ts";
import { taskPrompt } from "../core/prompts.ts";

const want = process.argv.slice(2);
const tpl = templates();
for (const s of chosen(want)) {
  const d = dir(s.code);
  const pdf = join(d, "prospectus.pdf");
  if (!has(pdf)) execFileSync("curl", ["-sSf", "-m", "300", "--retry", "3", "-o", pdf, s.url]);
  const sha = createHash("sha256").update(readFileSync(pdf)).digest("hex");
  if (sha !== s.sha256) throw new Error(`${s.code}: the file changed (sha256 ${sha})`);
  const doc = await openPdf(pdf);
  const f = await readFiling(doc);
  writeFileSync(join(d, "filing.json"), JSON.stringify(f));
  const gone = missing(f.chapters);
  if (gone.length) console.log(`${s.code}: chapters not found: ${gone.join(", ")}`);
  let chars = 0;
  for (const t of TASKS) {
    const p = pick(t, f.pages, f.chapters);
    const text = taskPrompt(tpl, t, p.pages, "both", f.names);
    chars += text.length;
    writeFileSync(join(dir(s.code, "prompts"), `${t}.txt`), text);
    if (p.dropped) console.log(`${s.code} ${t}: ${p.dropped} pages over budget were left out`);
  }
  console.log(`${s.code} ${s.short.en}: ${f.pages.length} pages, ${f.chapters.length} chapters, ${f.names.length} bilingual names, prompts ${Math.round(chars / 1000)}K characters`);
}
