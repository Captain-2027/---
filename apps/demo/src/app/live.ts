import { assemble, join, VERSION, type Analysis, type Filing } from "../core/assemble.ts";
import { missing } from "../core/chapters.ts";
import { cover } from "../core/cover.ts";
import { frame } from "../core/frame.ts";
import { findQuote } from "../core/locate.ts";
import { addZh, shortZh, zhName } from "../core/names.ts";
import { cost } from "../core/price.ts";
import { askPrompt, routePrompt, taskPrompt, type Lang, type Templates } from "../core/prompts.ts";
import { inChinese, readFiling, readMarks, type Filing as Read } from "../core/read.ts";
import { mend, problems, SCHEMA } from "../core/schema.ts";
import { search, splitAnswer } from "../core/search.ts";
import { pick, TASKS, type TaskKey } from "../core/select.ts";
import { simplified } from "../core/simplified.ts";
import { looseIn } from "../core/told.ts";
import type { Doc, Picture } from "./doc.ts";
import { keepBook, keepResult, nameOf, type Book, type Result } from "./keep.ts";
import { drawCover, drawPage, openPdf } from "./pdf.ts";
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

export type Upload = { code: string; stock: string | null; name: string; zh: string; file: Blob; pdf: () => Promise<any>; read: Read; prompts: Partial<Record<TaskKey, string>>; cost: number };
export class Refused extends Error { why: "badPdf" | "noText" | "noChapters" | "chinese"; constructor(why: Refused["why"]) { super(why); this.why = why; } }

const breathe = () => new Promise<void>((ok) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); ok(); }; c.port2.postMessage(0); });
/** The prompt of one task, asked for in both languages, so that the page can change its language without asking again. */
const promptOf = (k: TaskKey, read: Read) => taskPrompt(tpl, k, pick(k, read.pages, read.chapters).pages, "both", read.names);
/** Read a PDF in this browser. Nothing leaves it until the reader has seen the cost and agreed. */
export async function readFile(file: File, data: ArrayBuffer, code: string, on: (n: number, all: number) => void, gone: () => boolean): Promise<Upload | null> {
  let pdf: any;
  try { pdf = await openPdf(data); } catch (e) { if ((e as Error).message === "pdf.js") throw e; throw new Refused("badPdf"); }
  // the bookmarks tell it before 500 pages are read
  if (inChinese((await readMarks(pdf).catch(() => [])).map((m) => m.title))) { pdf.destroy?.(); throw new Refused("chinese"); }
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
  if (inChinese(read.pages.map((p) => p.items.map((i) => i.s).join("")))) throw new Refused("chinese");
  if (missing(read.chapters).length > 3) throw new Refused("noChapters");
  const prompts: Upload["prompts"] = {};
  for (const k of TASKS) { prompts[k] = promptOf(k, read); await breathe(); }
  const c = cover(read.pages), name = c.name ?? file.name.replace(/\.pdf$/i, ""), han = c.zh ?? zhName(read.names, name);
  return { code, stock: c.code, name, zh: han ? simplified(han) : "", file, pdf: async () => pdf, read, prompts, cost: cost(Object.values(prompts).reduce((s, x) => s + x!.length, 0)) };
}
export { nameOf };
/** A filing from an earlier visit. Its PDF is opened again only when a page has to be drawn. */
export function reopen(k: Book & Result, emit: (d: Doc) => void): Run {
  let pdf: Promise<any> | null = null;
  const up: Upload = { code: k.code, stock: k.stock, name: k.name, zh: k.zh, file: k.file, read: k.read, prompts: {}, cost: 0, pdf: () => { pdf ??= k.file.arrayBuffer().then(openPdf); pdf.catch(() => { pdf = null; }); return pdf; } };
  // a task that was cut off by closing the page, or answered in an older shape, waits to be asked for again
  return analyse(up, null, emit, { ...k, state: Object.fromEntries(TASKS.map((t) => [t, k.A.v === VERSION && k.state[t] === "done" ? "done" : "fail"])) as Doc["state"] });
}

const brief = (en: string) => en.replace(/,? ?(holdings?|group)?,? ?(co\.?,? ?ltd\.?|company limited|limited|ltd\.?|inc\.?|corporation|corp\.?)$/i, "").trim() || en;
/** Run the six tasks, two at a time. Each result is checked against the pages before anything of it is shown, and kept in this browser. */
export type Run = { doc: Doc; /** Asks again for every task that failed. */ again(): void; /** Nothing that comes back later is shown or kept. */ stop(): void; cite(add: Analysis["cites"]): number };
export function analyse(up: Upload, sample: Sample | null, emit: (d: Doc) => void, from?: Result): Run {
  const pics = new Map<number, Promise<Picture>>();
  const filing: Filing = {
    code: up.stock ?? "", name: { en: up.name, zh: up.zh }, short: { en: brief(up.name), zh: shortZh(up.zh) },
    url: null, published: null, pages: up.read.pages.length, labels: up.read.pages.map((p) => p.label), chapters: up.read.chapters,
  };
  const none: Analysis = { v: VERSION, filing, raw: {}, cites: [], checks: [], dropped: [], moved: 0 };
  let doc: Doc = {
    code: up.code, sample: false, A: from?.A.v === VERSION ? from.A : none, qa: [],
    error: from && "unfinished", state: from?.state ?? { profile: "wait", revenue: "wait", statements: "wait", risks: "wait", market: "wait", deal: "wait" },
    // drawn the way it was read: a filing kept by an earlier version of this page may hold a table that was not turned
    picture: (n) => { let p = pics.get(n); if (!p) { const page = up.read.pages[n - 1]; pics.set(n, (p = up.pdf().then((pdf) => drawPage(pdf, n, page.turn ?? 0)).then((x) => ({ ...x, ...frame(page) })))); p.catch(() => pics.delete(n)); } return p; },
    text: async () => up.read,
  };
  let gone = false, busy = 0, refused = false;
  const set = (d: Partial<Doc>) => { if (!gone) emit((doc = { ...doc, ...d })); };
  const keep = () => { if (!gone) keepResult({ code: up.code, A: doc.A, state: doc.state }); };
  const queue: TaskKey[] = from ? [] : [...TASKS];
  if (!from) {
    keep();
    up.pdf().then(drawCover).then((cover) => { if (!gone) keepBook({ code: up.code, stock: up.stock, name: up.name, zh: up.zh, pages: up.read.pages.length, at: Date.now(), cover, file: up.file, read: up.read }); });
  }
  const next = () => {
    while (busy < 2 && queue.length && !refused && !gone) { const t = queue.shift()!; busy++; run(t).finally(() => { busy--; next(); }); }
  };
  async function run(t: TaskKey) {
    set({ state: { ...doc.state, [t]: "run" } });
    try {
      const ask = sample ?? (await claude());
      if (!ask) throw { code: "signed_out" };
      const v = mend(await ask.json((up.prompts[t] ??= promptOf(t, up.read)), { modelTier: "default", cache: { gcTime: 86_400_000 } }), SCHEMA[t]);
      if (problems(v, SCHEMA[t]).length) throw { code: "invalid" };
      const a = assemble({ [t]: v }, up.read.pages, filing);
      addZh(a.raw.deal, up.read.names);
      set({ A: join(doc.A, a), state: { ...doc.state, [t]: "done" }, error: undefined });
      keep();
    } catch (e: any) {
      const code = typeof e?.code === "string" ? e.code : "invalid";
      // without permission every further call would be refused as well
      if (code === "not_granted" || code === "signed_out") { refused = true; queue.length = 0; set({ error: code, state: Object.fromEntries(TASKS.map((k) => [k, doc.state[k] === "done" ? "done" : "fail"])) as Doc["state"] }); }
      else set({ error: code, state: { ...doc.state, [t]: "fail" } });
    }
  }
  queueMicrotask(next);
  return { doc, stop: () => { gone = true; }, cite: (add) => { const n = doc.A.cites.length; set({ A: { ...doc.A, cites: [...doc.A.cites, ...add] } }); return n; }, again: () => {
    const lost = TASKS.filter((t) => doc.state[t] === "fail");
    if (!lost.length) return;
    refused = false; queue.push(...lost);
    set({ error: undefined, state: { ...doc.state, ...Object.fromEntries(lost.map((t) => [t, "wait"])) } });
    next();
  } };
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
  const refs: Answered["refs"] = s.refs.map((r) => {
    for (const n of [r.p, r.p + 1, r.p - 1]) { const h = pages[n - 1] && findQuote(pages[n - 1], r.q); if (h) return { n: r.n, cite: { p: n, q: r.q, boxes: h.boxes } }; }
    return { n: r.n, cite: null };
  });
  // figures that stand on none of its pages are named behind the last reference
  const got = refs.filter((r) => r.cite), odd = looseIn(s.answer, got.map((r) => pages[r.cite!.p - 1])), end = [...s.answer.matchAll(/\[(\d+)\]/g)].map((m) => got.find((r) => r.n === Number(m[1]))).filter(Boolean).at(-1);
  if (odd.length && end) end.cite!.odd = { zh: odd, en: odd };
  return { a: s.answer, refs };
}
