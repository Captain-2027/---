import type { Chapter, ChapterKey, Page } from "./types.ts";
import { layoutText } from "./layout.ts";

export type TaskKey = "profile" | "revenue" | "statements" | "risks" | "market" | "deal";
export const TASKS: TaskKey[] = ["profile", "revenue", "statements", "risks", "market", "deal"];

/** Character budget per task. The page's Claude call takes at most 256 KB, and shorter prompts read better. */
const BUDGET: Record<TaskKey, number> = {
  profile: 110_000, revenue: 70_000, statements: 90_000, risks: 190_000, market: 80_000, deal: 90_000,
};

const inChapter = (pages: Page[], ch: Chapter[], ...keys: ChapterKey[]) =>
  ch.filter((c) => keys.includes(c.key)).flatMap((c) => pages.slice(c.from - 1, c.to));

const text = new WeakMap<Page, string>();
export function pageText(p: Page): string {
  let t = text.get(p);
  if (t === undefined) text.set(p, (t = layoutText(p.items, p.w)));
  return t;
}

const flat = (p: Page) => pageText(p).replace(/\s+/g, " ");

function score(p: Page, words: [RegExp, number][]): number {
  const t = flat(p);
  let s = 0;
  for (const [re, w] of words) if (re.test(t)) s += w;
  return s;
}

const STATEMENT =
  /^(unaudited )?(interim )?(condensed )?consolidated (statements?|income statements?|balance sheets?|cash flows? statements?)( of (profit or loss|comprehensive (income|loss)|financial position|cash flows?|operations))?/i;
const NOTES = /^(notes to (the )?(historical|consolidated|interim)|(I|1)\.?\s+(general|corporate) information|consolidated statements? of changes in equity|(the )?(company.?s )?statements? of (financial position|changes in equity)( of the company)?)/i;

/** The primary statements in the accountants' report: each starts at its heading and runs until the next heading. */
export function statementPages(pages: Page[], ch: Chapter[]): Page[] {
  const src = inChapter(pages, ch, "accountants");
  const out: Page[] = [];
  let on = false;
  for (const p of src) {
    const head = pageText(p).split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 7);
    const starts = head.some((l) => l.length < 110 && STATEMENT.test(l) && !/changes in equity/i.test(l) && !/\bnotes?\b/i.test(l));
    const stops = head.some((l) => NOTES.test(l));
    if (starts) on = true;
    else if (stops) on = false;
    // a statement page is mostly figures
    const figures = (flat(p).match(/\(?\d{1,3}(,\d{3})+\)?/g) ?? []).length;
    if (on && figures > 8) out.push(p);
    if (out.length >= 14) break;
  }
  return out;
}

const REVENUE: [RegExp, number][] = [
  [/breakdown of (our )?(total )?revenue/i, 6],
  [/revenue (contribution )?by (product|segment|service|geograph|region|business|customer|application|type)/i, 4],
  [/five largest customers/i, 5], [/largest customer/i, 2],
  [/five largest suppliers/i, 5], [/largest supplier/i, 2],
  [/% of (our )?total revenue/i, 1], [/geographic(al)? (region|location|market)/i, 1],
];

/** Facts that show a risk has already happened. They stand in the business and financial chapters, not in the risk chapter. */
const TROUBLE: [RegExp, number][] = [
  [/third[- ]party payment/i, 5], [/(patent|legal|arbitration) (dispute|proceeding)s?.{0,200}(injunction|damages|pending|ongoing)/i, 5],
  [/sanction(s|ed)? (risk|countr|region|activit)/i, 4], [/entity list/i, 3], [/non-compliance/i, 3],
  [/gross profit margin (decreased|declined|dropped)/i, 4], [/net cash (flows )?used in operating activities/i, 4],
  [/(receivables?|inventor(y|ies)) turnover days/i, 3], [/subsequent(ly)? settle/i, 2], [/redemption liabilit/i, 2], [/net (current )?liabilit/i, 2],
];

export type Pick = { task: TaskKey; pages: Page[]; chars: number; dropped: number };

/** Which pages each task reads. Pages are kept in order; when over budget the least relevant go first. */
export function pick(task: TaskKey, pages: Page[], ch: Chapter[]): Pick {
  const uniq = (a: Page[]) => [...new Set(a)].sort((p, q) => p.n - q.n);
  let sel: Page[] = [];
  let rank: (p: Page) => number = () => 0;
  if (task === "profile") {
    // the opening of the business chapter ranks the company in its main product; the summary often gives the flattering total only
    const opening = [...inChapter(pages, ch, "business").slice(0, 3), ...inChapter(pages, ch, "history").slice(0, 1)];
    sel = [...inChapter(pages, ch, "cover").slice(0, 3), ...inChapter(pages, ch, "timetable").slice(0, 3), ...inChapter(pages, ch, "summary"), ...opening];
    const keep = new Set(opening);
    rank = (p) => (keep.has(p) ? 1e6 : -p.n); // drop from the end of the summary first
  } else if (task === "revenue") {
    const pool = inChapter(pages, ch, "summary", "business", "financial");
    const scored = pool.map((p) => [p, score(p, REVENUE)] as const).filter(([, s]) => s >= 4);
    const m = new Map(scored);
    rank = (p) => (m.get(p) ?? 0) - p.n / 10_000;
    sel = scored.sort((a, b) => b[1] - a[1] || a[0].n - b[0].n).slice(0, 16).map(([p]) => p);
  } else if (task === "statements") {
    const ratios = inChapter(pages, ch, "summary", "financial").filter((p) => /(key )?financial ratios/i.test(flat(p)) && /%/.test(flat(p))).slice(0, 2);
    const days = (what: RegExp) => inChapter(pages, ch, "financial").filter((p) => what.test(flat(p)) && /\btable\b/i.test(flat(p))).slice(0, 2);
    // what moved the profit: the paragraphs headed "Profit for the Year", and the adjusted figure if there is one
    const why = inChapter(pages, ch, "financial").filter((p) => /^\s*(net )?(profit|loss)( [a-z/()-]+){0,6} for the year(\/period)?:?\s*(as a result|$)/im.test(pageText(p))).slice(0, 2);
    const adjusted = inChapter(pages, ch, "summary", "financial").filter((p) => /adjusted net (profit|loss|income)/i.test(flat(p)) && /reconcil/i.test(flat(p))).slice(0, 1);
    sel = [...statementPages(pages, ch), ...ratios, ...days(/(receivables?|average) turnover days/i), ...days(/inventor(y|ies) turnover days/i), ...why.flatMap((p) => [pages[p.n - 2], p]), ...adjusted];
  } else if (task === "risks") {
    // the chapter opens with a list of the agreements; the amounts are further in, under "annual caps"
    const chapter = inChapter(pages, ch, "connected");
    const caps = chapter.slice(1).filter((p) => /annual caps?/i.test(flat(p)) && /(RMB|HK\$|US\$) ?[\d,.]+/.test(flat(p)));
    const connected = uniq([...chapter.slice(0, 1), ...caps.slice(0, 6), ...(caps.length ? [] : chapter.slice(1, 4))]);
    const recent = [
      ...inChapter(pages, ch, "summary").filter((p) => /recent development|no material adverse change|connected transaction|legal proceeding/i.test(flat(p))),
      ...inChapter(pages, ch, "financial").filter((p) => /^\s*(recent developments?|subsequent (events?|developments?))/im.test(pageText(p))).slice(0, 2),
    ];
    const facts = inChapter(pages, ch, "business", "financial").map((p) => [p, score(p, TROUBLE)] as const).filter(([, s]) => s >= 4)
      .sort((a, b) => b[1] - a[1] || a[0].n - b[0].n).slice(0, 10).map(([p]) => p);
    sel = [...recent, ...inChapter(pages, ch, "risk"), ...facts, ...connected];
    const keep = new Set([...recent, ...facts, ...connected]);
    rank = (p) => (keep.has(p) ? 1e6 : -p.n);
  } else if (task === "market") {
    const comp = inChapter(pages, ch, "business", "summary").filter((p) => /^\s*(our )?compet(ition|itive landscape)\s*$/im.test(pageText(p))).slice(0, 3);
    sel = [...inChapter(pages, ch, "industry"), ...comp];
    rank = (p) => score(p, [[/compet/i, 3], [/rank/i, 3], [/market share/i, 3], [/Company A\b/, 4]]) - p.n / 10_000;
  } else {
    // stakes before and after the offering stand in up to three chapters, depending on the filing
    const holders = [
      ...inChapter(pages, ch, "controlling").slice(0, 1),
      ...inChapter(pages, ch, "history").filter((p, i, all) => {
        const table = (x?: Page) => !!x && /^\s*capitali[sz]ation of (our|the) (company|group)\s*$/im.test(pageText(x));
        return table(p) || (table(all[i - 1]) && (pageText(p).match(/%/g) ?? []).length > 12);
      }).slice(0, 2),
    ];
    sel = [...inChapter(pages, ch, "proceeds"), ...inChapter(pages, ch, "shareholders"), ...holders, ...inChapter(pages, ch, "cornerstone")];
    rank = (p) => score(p, [[/table/i, 1], [/Cornerstone Investor/i, 2], [/%/, 2], [/net proceeds/i, 2], [/subscription amount|investment amount/i, 4]]) - p.n / 10_000;
  }
  sel = uniq(sel);
  let chars = sel.reduce((s, p) => s + pageText(p).length + 40, 0);
  let dropped = 0;
  while (chars > BUDGET[task] && sel.length > 1) {
    const worst = sel.reduce((a, b) => (rank(b) < rank(a) ? b : a));
    sel = sel.filter((p) => p !== worst);
    chars -= pageText(worst).length + 40;
    dropped++;
  }
  return { task, pages: sel, chars, dropped };
}

/** Pages with their numbers, ready for a prompt. */
export const tagged = (pages: Page[]) =>
  pages.map((p) => `<page n="${p.n}">\n${pageText(p)}\n</page>`).join("\n");
