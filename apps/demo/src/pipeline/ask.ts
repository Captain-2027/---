// Prepared answers for the samples, made with the same prompts and page search as a live question.
//   node src/pipeline/ask.ts route    writes .cache/<code>/ask/<i>.route.txt
//   node src/pipeline/ask.ts pages    reads the <i>.route.json replies and writes <i>.<lang>.txt
//   node src/pipeline/ask.ts check    checks every reference in data/answers/<code>/ask/<i>.<lang>.md and writes .cache/<code>/qa.json
//                                     (--from=cache: the replies as they came, .cache/<code>/ask/<i>.<lang>.md)
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ANSWERS, CACHE, ROOT, sources, templates, dir, has, json } from "./files.ts";
import { looseIn } from "../core/told.ts";
import { routePrompt, askPrompt } from "../core/prompts.ts";
import { search, splitAnswer } from "../core/search.ts";
import { findQuote } from "../core/locate.ts";

const questions = json(join(ROOT, "data", "questions.json")) as Record<string, { zh: string; en: string }[]>;
const tpl = templates();
const step = process.argv[2];
const cache = process.argv.includes("--from=cache");
for (const s of sources()) {
  const d = dir(s.code, "ask");
  const f = json(join(CACHE, s.code, "filing.json"));
  const done: any[] = [];
  let refs = 0, bad = 0;
  for (const [i, q] of (questions[s.code] ?? []).entries()) {
    if (step === "route") writeFileSync(join(d, `${i}.route.txt`), routePrompt(tpl, q.zh, f.chapters));
    if (step === "pages") {
      const want = json(join(d, `${i}.route.json`));
      const pages = search(f.pages, f.chapters, want);
      for (const lang of ["zh", "en"] as const) writeFileSync(join(d, `${i}.${lang}.txt`), askPrompt(tpl, q[lang], pages, lang, [], f.names));
      console.log(`${s.code} ${q.zh} [${want.chapters.join(", ")}] p${pages.map((p) => p.n).join(" ")}`);
    }
    if (step === "check") {
      const item: any = { q };
      for (const lang of ["zh", "en"] as const) {
        const file = join(cache ? d : join(ANSWERS, s.code, "ask"), `${i}.${lang}.md`);
        if (!has(file)) { console.log(`${s.code} ${i}.${lang}: no reply`); continue; }
        const a = splitAnswer(readFileSync(file, "utf8"));
        const cites = a.refs.flatMap((r) => {
          refs++;
          const near = [r.p, r.p + 1, r.p - 1].find((n) => f.pages[n - 1] && findQuote(f.pages[n - 1], r.q));
          if (!near) { bad++; console.log(`${s.code} ${i}.${lang} [${r.n}] not on p${r.p}: ${r.q}`); return []; }
          return [{ n: r.n, p: near, q: r.q, boxes: findQuote(f.pages[near - 1], r.q)!.boxes }];
        });
        const used = [...a.answer.matchAll(/\[(\d+)\]/g)].map((m) => +m[1]);
        for (const n of new Set(used)) if (!cites.some((c) => c.n === n)) console.log(`${s.code} ${i}.${lang}: [${n}] has no reference`);
        const odd = looseIn(a.answer, cites.map((c) => f.pages[c.p - 1]));
        if (odd.length) { bad++; console.log(`${s.code} ${i}.${lang}: on none of its pages: ${odd.join(", ")}`); }
        item[lang] = { a: a.answer, cites };
      }
      done.push(item);
    }
  }
  if (step === "check") { writeFileSync(join(CACHE, s.code, "qa.json"), JSON.stringify(done)); console.log(`${s.code}: ${refs - bad}/${refs} references proven`); }
}
