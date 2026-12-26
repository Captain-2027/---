import type { Chapter, ChapterKey, Page } from "./types.ts";
import { layoutText } from "./layout.ts";

export type TaskKey = "profile" | "revenue" | "statements" | "risks" | "market" | "deal";
export const TASKS: TaskKey[] = ["profile", "revenue", "statements", "risks", "market", "deal"];

/** Character budget per task: enough for nearly every filing measured, and under the 256 KB one Claude call can take. */
const BUDGET: Record<TaskKey, number> = {
  profile: 130_000, revenue: 80_000, statements: 100_000, risks: 190_000, market: 120_000, deal: 120_000,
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
    // justified headings are printed with wide gaps between the words
    const lines = pageText(p).split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
    // a sentence of the auditor's letter that wraps at these words starts in lower case; a heading never does
    const title = (l: string) => /^[A-Z]/.test(l) && l.length < 110 && STATEMENT.test(l) && !/changes in equity/i.test(l) && !/\bnotes?\b/i.test(l);
    // some reports print the group and the company side by side under one plain heading
    const both = lines.slice(0, 7).some((l) => /^statements? of financial position$/i.test(l)) && lines.slice(0, 9).some((l) => /^the group\b/i.test(l));
    const stops = !both && lines.slice(0, 7).some((l) => NOTES.test(l));
    // the first statement can start in the middle of a page, below the introduction
    const starts = both || lines.slice(0, 7).some(title) || (!stops && lines.slice(7).some((l) => !/[.,;]$/.test(l) && title(l)));
    if (starts) on = true;
    else if (stops) on = false;
    // a statement page is mostly figures
    const figures = (flat(p).match(/\(?\d{1,3}(,\d{3})+\)?/g) ?? []).length;
    if (on && figures > 8) out.push(p);
    if (out.length >= 14) break;
  }
  return out;
}

/** Filings word their revenue tables in many ways ("breakdown of our revenue by", "revenue breakdown by", "sets forth our revenue … by"). */
const REVENUE_TABLE = /breakdown of (our |the )?(total )?revenue|revenue breakdown|sets? (forth|out) (our|the) (total )?revenue|\brevenue (contribution )?by (?!RMB|HK|US|\d|approx)/i;
const REGION = /\bby (the )?(geograph|region|location|countr|jurisdiction)|geographic(al)? (region|location|market)/i;
/** A row of totals in per cent: "Total 2,026,120 100.0 2,561,117 100.0 …" */
const totals = (p: Page) => pageText(p).split("\n").some((l) => (l.match(/(?<![\d,.])100(\.0+)?(?![\d,.])/g) ?? []).length >= 2);

/** What the revenue answer needs. Each topic has its own places on the reading list, so that a long one cannot crowd out another. */
const REVENUE: { places: number; score: (p: Page) => number }[] = [
  { places: 6, score: (p) => (REVENUE_TABLE.test(flat(p)) ? 3 + (totals(p) ? 3 : 0) : 0) },
  { places: 3, score: (p) => (/revenue/i.test(flat(p)) && REGION.test(flat(p)) && totals(p) ? 6 : 0) },
  { places: 3, score: (p) => score(p, [[/five largest customers[^%]{0,300}\d%/i, 5], [/largest customer[^%]{0,200}\d%/i, 3]]) },
  { places: 3, score: (p) => score(p, [[/five largest suppliers[^%]{0,300}\d%/i, 5], [/largest supplier[^%]{0,200}\d%/i, 3]]) },
];

/** Facts that show a risk has already happened. They stand in the business and financial chapters, not in the risk chapter. */
const TROUBLE: [RegExp, number][] = [
  [/third[- ]party payment/i, 5], [/(patent|legal|arbitration) (dispute|proceeding)s?.{0,200}(injunction|damages|pending|ongoing)/i, 5],
  [/sanction(s|ed)? (risk|countr|region|activit)/i, 4], [/entity list/i, 3], [/non-compliance/i, 3],
  [/gross profit margin (decreased|declined|dropped)/i, 4], [/net cash (flows )?used in operating activities/i, 4],
  [/(receivables?|inventor(y|ies)) turnover days/i, 3], [/subsequent(ly)? settle/i, 2], [/redemption liabilit/i, 2], [/net (current )?liabilit/i, 2],
  [/\bSeasonality\b.{0,120}(season|fluctuat|second half|fourth quarter)/i, 4],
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
    const m = new Map<Page, number>();
    for (const { places, score } of REVENUE) {
      const best = pool.map((p) => [p, score(p)] as const).filter(([, s]) => s >= 3).sort((a, b) => b[1] - a[1] || a[0].n - b[0].n).slice(0, places);
      for (const [p, s] of best) m.set(p, (m.get(p) ?? 0) + s);
    }
    rank = (p) => (m.get(p) ?? 0) - p.n / 10_000;
    sel = [...m.keys()];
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
    // who the holders are: the page that introduces the founder
    const founder = inChapter(pages, ch, "directors").filter((p) => /\bfounders?\b|controlling shareholders?/i.test(flat(p))).slice(0, 1);
    sel = [...inChapter(pages, ch, "proceeds"), ...inChapter(pages, ch, "shareholders"), ...holders, ...founder, ...inChapter(pages, ch, "cornerstone")];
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
