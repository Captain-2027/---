import { assemble, join, type Analysis, type Filing } from "../core/assemble.ts";
import { missing } from "../core/chapters.ts";
import { cover } from "../core/cover.ts";
import { frame } from "../core/frame.ts";
import { findQuote } from "../core/locate.ts";
import { zhName } from "../core/names.ts";
import { cost } from "../core/price.ts";
import { askPrompt, routePrompt, taskPrompt, type Lang, type Templates } from "../core/prompts.ts";
import { readFiling, type Filing as Read } from "../core/read.ts";
import { mend, problems, SCHEMA } from "../core/schema.ts";
import { search, splitAnswer } from "../core/search.ts";
import { pick, TASKS, type TaskKey } from "../core/select.ts";
import { simplified } from "../core/simplified.ts";
import type { Doc, Picture } from "./doc.ts";
import { drawPage, openPdf } from "./pdf.ts";
import _rules from "../../prompts/_rules.md";
import _investors from "../../prompts/_investors.md";
import investors from "../../prompts/investors.md";
import profile from "../../prompts/profile.md";
import revenue from "../../prompts/revenue.md";
import statements from "../../prompts/statements.md";
import risks from "../../prompts/risks.md";
import market from "../../prompts/market.md";
import deal from "../../prompts/deal.md";
import ask from "../../prompts/ask.md";
import route from "../../prompts/route.md";

const tpl = Object.fromEntries(Object.entries({ _rules, _investors, investors, profile, revenue, statements, risks, market, deal, ask, route }).map(([k, v]) => [k, v.trim() + "\n"])) as Templates;

/** The page's own Claude call, on the account of whoever is looking. Null outside Claude, or when signed out. */
type Options = { modelTier?: "quick" | "default" | "complex"; onText?(u: { text: string; delta: string }): void; signal?: AbortSignal; cache?: boolean | { gcTime?: number } };
export type Sample = ((input: string, o?: Options) => Promise<{ text: string; truncated: boolean }>) & { json(input: string, o?: Options): Promise<any> };
let got: Promise<Sample | null> | null = null;
export const claude = (): Promise<Sample | null> => (got ??= Promise.resolve((globalThis as any).claude?.use?.("sample") ?? null).catch(() => null));

export type Upload = { file: string; code: string; stock: string | null; name: string; zh: string; pdf: any; read: Read; prompts: Record<TaskKey, string>; cost: number };
export class Refused extends Error { why: "badPdf" | "noText" | "noChapters"; constructor(why: Refused["why"]) { super(why); this.why = why; } }

const breathe = () => new Promise<void>((ok) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); ok(); }; c.port2.postMessage(0); });
/** Read a PDF in this browser. Nothing leaves it until the reader has seen the cost and agreed. */
export async function readFile(file: File, lang: Lang, on: (n: number, all: number) => void, gone: () => boolean): Promise<Upload | null> {
  let pdf: any;
  try { pdf = await openPdf(await file.arrayBuffer()); } catch (e) { if ((e as Error).message === "pdf.js") throw e; throw new Refused("badPdf"); }
  let t = performance.now();
  const stop = {};
  let read: Read;
  try {
    read = await readFiling(pdf, async (n, all) => {
      on(n, all);
      if (gone()) throw stop;
      if (performance.now() - t > 30) { await breathe(); t = performance.now(); }
    });
  } catch (e) { pdf.destroy?.(); if (e === stop) return null; throw new Refused("badPdf"); }
  if (read.pages.filter((p) => p.items.length > 5).length < read.pages.length * 0.3) throw new Refused("noText");
  if (missing(read.chapters).length > 3) throw new Refused("noChapters");
  const prompts = {} as Record<TaskKey, string>;
  for (const k of TASKS) { prompts[k] = taskPrompt(tpl, k, pick(k, read.pages, read.chapters).pages, lang, read.names); await breathe(); }
  const c = cover(read.pages), name = c.name ?? file.name.replace(/\.pdf$/i, ""), han = c.zh ?? zhName(read.names, name);
  return { file: file.name, code: `u${c.code ?? "0"}`, stock: c.code, name, zh: han ? simplified(han) : "", pdf, read, prompts, cost: cost(Object.values(prompts).reduce((s, x) => s + x.length, 0)) };
}

const brief = (en: string) => en.replace(/,? ?(holdings?|group)?,? ?(co\.?,? ?ltd\.?|company limited|limited|ltd\.?|inc\.?|corporation|corp\.?)$/i, "").trim() || en;
/** Run the six tasks, two at a time. Each result is checked against the pages before anything of it is shown. */
export type Run = { doc: Doc; again(t: TaskKey): void; cite(add: Analysis["cites"]): number };
export function analyse(up: Upload, sample: Sample, emit: (d: Doc) => void): Run {
  const pics = new Map<number, Promise<Picture>>();
  const filing: Filing = {
    code: up.stock ?? "", name: { en: up.name, zh: up.zh }, short: { en: brief(up.name), zh: up.zh.replace(/(股份)?有限公司$|公司$/, "") },
    url: null, published: null, pages: up.read.pages.length, labels: up.read.pages.map((p) => p.label), chapters: up.read.chapters,
  };
  const none: Analysis = { v: 1, filing, raw: {}, cites: [], checks: [], dropped: [], moved: 0 };
  let doc: Doc = {
    code: up.code, sample: false, A: none, qa: [],
    state: { profile: "wait", revenue: "wait", statements: "wait", risks: "wait", market: "wait", deal: "wait" },
    picture: (n) => { let p = pics.get(n); if (!p) { pics.set(n, (p = drawPage(up.pdf, n).then((x) => ({ ...x, ...frame(up.read.pages[n - 1]) })))); p.catch(() => pics.delete(n)); } return p; },
    text: async () => up.read,
  };
  const set = (d: Partial<Doc>) => { doc = { ...doc, ...d }; emit(doc); };
  const queue: TaskKey[] = [...TASKS];
  let busy = 0, refused = false;
  const next = () => {
    while (busy < 2 && queue.length && !refused) { const t = queue.shift()!; busy++; run(t).finally(() => { busy--; next(); }); }
  };
  async function run(t: TaskKey) {
    set({ state: { ...doc.state, [t]: "run" } });
    try {
      const v = mend(await sample.json(up.prompts[t], { modelTier: "default", cache: { gcTime: 86_400_000 } }), SCHEMA[t]);
      if (problems(v, SCHEMA[t]).length) throw { code: "invalid" };
      set({ A: join(doc.A, assemble({ [t]: v }, up.read.pages, filing)), state: { ...doc.state, [t]: "done" }, error: undefined });
    } catch (e: any) {
      const code = typeof e?.code === "string" ? e.code : "invalid";
      // without permission every further call would be refused as well
      if (code === "not_granted") { refused = true; queue.length = 0; set({ error: code, state: Object.fromEntries(TASKS.map((k) => [k, doc.state[k] === "done" ? "done" : "fail"])) as Doc["state"] }); }
      else set({ error: code, state: { ...doc.state, [t]: "fail" } });
    }
  }
  queueMicrotask(next);
  return { doc, cite: (add) => { const n = doc.A.cites.length; set({ A: { ...doc.A, cites: [...doc.A.cites, ...add] } }); return n; }, again: (t) => { if (doc.state[t] !== "fail") return; refused = false; queue.push(t); set({ state: { ...doc.state, [t]: "wait" } }); next(); } };
}

export type Answered = { a: string; refs: { n: number; cite: Analysis["cites"][number] | null }[] };
/** Answer a question from the pages that are most likely to hold the answer, then check every reference on its page. */
export async function answer(doc: Doc, q: string, lang: Lang, before: { q: string; a: string }[], sample: Sample, signal: AbortSignal, on: (step: "find" | "write", text: string) => void): Promise<Answered> {
  on("find", "");
  const { pages, chapters, names } = await doc.text();
  const want = await sample.json(routePrompt(tpl, q, chapters), { modelTier: "quick", signal }).catch((e) => { if (e?.code === "invalid_json") return null; throw e; });
  const list = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string") : []);
  const terms = list(want?.terms), found = search(pages, chapters, { chapters: list(want?.chapters), terms: terms.length ? terms : q.split(/\s+/) });
  on("write", "");
  const { text } = await sample(askPrompt(tpl, q, found, lang, before.slice(-3), names), { modelTier: "default", signal, onText: (u) => on("write", splitAnswer(u.text).answer) });
  const s = splitAnswer(text);
  return { a: s.answer, refs: s.refs.map((r) => {
    for (const n of [r.p, r.p + 1, r.p - 1]) { const h = pages[n - 1] && findQuote(pages[n - 1], r.q); if (h) return { n: r.n, cite: { p: n, q: r.q, boxes: h.boxes } }; }
    return { n: r.n, cite: null };
  }) };
}
