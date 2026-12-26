import type { Chapter, ChapterKey, Page } from "./types.ts";
import { layoutText } from "./layout.ts";

export type TaskKey = "profile" | "revenue" | "statements" | "risks" | "market" | "deal";
export const TASKS: TaskKey[] = ["profile", "revenue", "statements", "risks", "market", "deal"];

/** Character budget per task: enough for nearly every filing measured, and under the 256 KB one Claude call can take. */
const BUDGET: Record<TaskKey, number> = {
  profile: 140_000, revenue: 130_000, statements: 100_000, risks: 190_000, market: 120_000, deal: 135_000,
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
/** Text in the order the file draws it: a heading that wraps inside a narrow table column stays in one piece. */
const drawn = (p: Page) => p.items.map((i) => i.s).join(" ").replace(/\s+/g, " ");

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
const REGION = /\bby (the )?(geograph|region|location|countr|jurisdiction|(service|sales|operating|business) areas?\b)|geographic(al)? (region|location|market)/i;
const CHANNEL = /revenue[^.]{0,80}\bby (sales |distribution )?(channel|model)s?\b/i;
/** How many customers there are, period by period: "Number of new customers 198 153 130". */
const COUNTS = /number of (our )?((paying|active|new|existing|end|key|major|large|direct) )?(customers|clients|users|subscribers|members)\b[^%]{0,60}?(\d[\d,]*(\(\d\))? +){2}\d/i;
/** A row of totals in per cent: "Total 2,026,120 100.0 2,561,117 100.0 …" */
const totals = (p: Page) => pageText(p).split("\n").some((l) => (l.match(/(?<![\d,.])100(\.0+)?(?![\d,.])/g) ?? []).length >= 2);

/** A list of questions a task has to answer. Each has its own places on the reading list, so that a long one cannot crowd out another. */
type Topic = { places: number; score: (p: Page) => number };
/** The pages with the best score for each topic, with what they score in all. */
function best(topics: Topic[], pool: Page[], least = 1): Map<Page, number> {
  const m = new Map<Page, number>();
  for (const { places, score } of topics) {
    const top = pool.map((p) => [p, score(p)] as const).filter(([, s]) => s >= least).sort((a, b) => b[1] - a[1] || a[0].n - b[0].n).slice(0, places);
    for (const [p, s] of top) m.set(p, (m.get(p) ?? 0) + s);
  }
  return m;
}
/** Lines of a table that lists customers or suppliers one by one: "1 Customer C 107,312 53.6 …". */
const one = (who: "customer" | "supplier") => new RegExp(`^\\s*(\\d{1,2}\\.?\\s+)?(our )?${who}\\s+(group\\s+)?[A-Z]{1,2}\\b(?!.*\\b(is|was|are|were|has|had)\\b).*\\d`, "i");
/** These tables, up to four pages of them, and the page after the last for its notes. The last page carries the latest period. */
function listed(pool: Page[], who: "customer" | "supplier"): Page[] {
  const at = pool.filter((p) => pageText(p).split("\n").filter((l) => one(who).test(l)).length >= 3).slice(-4), end = at.at(-1);
  return end ? [...at, ...pool.filter((p) => p.n === end.n + 1).slice(0, 1)] : [];
}

const REVENUE: (Topic & { notes?: true })[] = [
  { places: 6, score: (p) => (REVENUE_TABLE.test(flat(p)) ? 3 + (totals(p) ? 3 : 0) : 0) },
  { places: 3, score: (p) => (/revenue/i.test(flat(p)) && REGION.test(flat(p)) && totals(p) ? 6 : 0) },
  { places: 3, score: (p) => score(p, [[/(five largest|top five|largest five) customers[^%]{0,300}\d%/i, 5], [/largest customer[^%]{0,200}\d%/i, 3]]) },
  { places: 3, score: (p) => score(p, [[/(five largest|top five|largest five) suppliers[^%]{0,300}\d%/i, 5], [/largest supplier[^%]{0,200}\d%/i, 3]]) },
  // a split by place without other lines in it: the note on geographical information in the accountants' report
  { places: 1, notes: true, score: (p) => (/geographic(al)? (information|areas?|markets?|segments?)/i.test(flat(p)) && (flat(p).match(/\d{1,3},\d{3}/g) ?? []).length > 5 ? (/revenue from external customers|revenue/i.test(flat(p)) ? 5 : 0) : 0) },
  // which of them is related to the company: "Save for Supplier H, all our top five suppliers are Independent Third Parties"
  { places: 2, score: (p) => (/(save (for|as)|except (for|as)|other than)[^.]{0,300}(top five|five largest|largest five)[^.]{0,200}independent third part|(top five|five largest|largest five) (customers|suppliers)[^.]{0,200}(save|except|other than)[^.]{0,200}independent third part/i.test(flat(p)) ? 5 : 0) },
];

/** A pattern inside one sentence: "…" is any character that does not end it. The point in "RMB36.5 million" does not. */
const near = (s: TemplateStringsArray) => new RegExp(s.raw[0].replaceAll("…", String.raw`(?:[^.]|\.(?=\d))`), "i");
const has = (...res: [RegExp, number][]) => (p: Page) => score(p, res);
/**
 * Facts that show a risk has already happened, with the reason the filing gives. They stand in the business and financial
 * chapters, not in the risk chapter.
 */
const TROUBLE: Topic[] = [
  // the figures: why the margin fell, what used the cash, what is owed and can still be drawn, who pays late, what lies idle
  { places: 2, score: has([near`gross (profit )?margin…{0,80}(decreased|declined|dropped|fell)`, 3], [near`gross (profit )?margin…{0,250}(primarily|mainly|due to|attributable|as a result)`, 2], [/\b(three|four|five|six|seven|eight|nine) months ended\b|\b[3-9]M20\d\d\b/i, 1]) },
  { places: 2, score: has([near`net current liabilities…{0,60}(RMB|HK\$|US\$) ?[\d.,]+`, 4], [near`net current (assets|liabilities)…{0,300}(primarily|mainly|attributable|due to)`, 2]) },
  { places: 1, score: has([near`(net cash|cash (out|in)?flows?)…{0,40}operating activities…{0,400}(primarily|mainly|adjusted|as a result|attributable)`, 4], [/(increase|decrease) in (trade|inventor)/i, 1]) },
  { places: 1, score: has([/\bindebtedness\b[^%]{0,500}\bborrowings\b[^%]{0,400}\d{1,3},\d{3}/i, 4], [near`un(utili[sz]ed|drawn|used)…{0,80}(facilit|credit)|(facilit|credit)…{0,120}un(utili[sz]ed|drawn|used)`, 2]) },
  { places: 2, score: has([/(receivables?|inventor(y|ies)) turnover days/i, 3], [/subsequent(ly)? settle/i, 2]) },
  { places: 1, score: has([near`(receivables|inventories)…{0,60}(increased|rose)…{0,250}(primarily|mainly|attributable|due to)`, 3]) },
  { places: 1, score: has([/utili[sz]ation rates?/i, 3], [/(designed|production) capacity[^%]{0,900}\d%?/i, 1]) },
  // the law: missing permits and unpaid contributions with their size, disputes, fines, sanctions and rules on who may invest
  { places: 1, score: has([near`(without|lack of|failure to (obtain|renew|complete)|not (yet )?(been )?(obtained?|completed?))…{0,100}(permits?|licen[cs]es?|certificates?)\b`, 3], [near`(represent|account)…{0,60}\d%…{0,120}(capacity|revenue|area)`, 2]) },
  { places: 1, score: has([/(social insurance|housing provident)[^%]{0,500}(shortfall|not (made|paid)|insufficient)[^%]{0,300}(RMB|HK\$) ?[\d.,]+/i, 5], [near`shortfall…{0,120}(social insurance|housing provident)`, 5]) },
  { places: 2, score: has([/plaintiff|defendant|claimant|\blaw ?suits? (against|filed|by)|injuncti|infringement (proceeding|dispute|claim)|arbitra(tion|l) (award|tribunal)/i, 2], [near`(proceedings?|claims?|claimed|lawsuits?|disputes?|damages)…{0,200}(RMB|HK\$|US\$|EUR|€) ?[\d.,]+`, 2], [/\b(pending|ongoing|first[- ]instance|appeal)/i, 1]) },
  { places: 1, score: has([near`(non-compliance|penalt(y|ies)|fined?s?)\b(?!…{0,200}\bleases?\b)…{0,200}(RMB|HK\$) ?[\d.,]+`, 3]) },
  // shares that have to be bought back, or a minority to be bought out: the amount stands in a sentence or in a table
  { places: 1, score: has([/redemption liabilit(y|ies)\b[^%]{0,160}\d{1,3},\d{3}/i, 2], [/contractually obliged|put option/i, 1]) },
  { places: 1, score: has([near`(put option|redemption (right|obligation|liabilit)|repurchase (right|obligation)(?!s? (recogni[sz]ed )?under)|buy-?back (right|obligation|undertaking)|obligat…{0,60}(acquire|repurchase|purchase|redeem))…{0,300}(RMB|HK\$|US\$) ?[\d.,]+`, 3], [/non-?controlling|minority|terminat|restor|cease/i, 1]) },
  { places: 2, score: has([/sanction(s|ed)? (risk|countr|region|activit)/i, 4], [/entity list|covered foreign person|outbound investment/i, 3], [/export control/i, 2]) },
  { places: 1, score: has([/third[- ]party payments?\b(?! (platform|channel|service|provider|tool|method|solution|system|processor))/i, 5]) },
  // the trade: customers that stay away, shops that close, patents that run out, trials that failed, seasons
  { places: 1, score: has([COUNTS, 4]) },
  { places: 1, score: has([/(number of|total) [a-z- ]{0,30}(stores?|outlets?|franchisees?|distributors?) (closed|terminated|opened)|renewal rate[^%]{0,120}\d%/i, 4]) },
  { places: 1, score: has([/patents?[^.]{0,200}\bexpir(e|es|y|ation)\b[^.]{0,120}\b20[2-4]\d\b|\bexpir(e|es|y|ation)\b[^.]{0,120}\bpatents?\b[^.]{0,120}\b20[2-4]\d\b/i, 4]) },
  { places: 1, score: has([/(did not|failed to) (meet|reach|achieve|show)[^.]{0,80}(primary|endpoint|statistically significant)/i, 4]) },
  { places: 1, score: has([/\bSeasonality\b.{0,120}(season|fluctuat|second half|fourth quarter)/i, 4]) },
];

/** The table of all stakes before and after the offering, with its notes. Its heading differs from filing to filing, and some have none. */
function stakes(history: Page[]): Page[] {
  const rows = (p?: Page) => (p ? pageText(p).split("\n").filter((l) => (l.match(/\d+(\.\d+)?%/g) ?? []).length > 1).length : 0);
  const scored = history.map((p, i) => {
    // column heads that wrap are whole only in the order the file draws them
    const t = `${flat(p)} ${drawn(p)}`, head = /^\s*(our )?(capitali[sz]ation( table)?( of (our|the) (company|group))?|shareholding structure( of (our|the) (company|group))?)\s*$/im.test(pageText(p));
    const both = /latest practicable date|before the (completion|global offering)|prior to the/i.test(t) && /(after|following|upon) (the )?(completion|listing|global offering)/i.test(t);
    return { i, v: Math.max(rows(p), rows(history[i + 1])) < 6 || !(head || both) ? 0 : (head ? 10 : 0) + (both ? 5 : 0) + Math.min(rows(p), 20) };
  });
  const best = scored.reduce((a, b) => (b.v > a.v ? b : a), { i: -1, v: 0 });
  if (!best.v) return [];
  const out = [history[best.i]];
  for (const next of history.slice(best.i + 1, best.i + 4)) { if (rows(next) < 6 && !/^\s*notes?\s*:/im.test(pageText(next)) && !/^\s*\(\d{1,2}\)/m.test(pageText(next).split("\n").slice(0, 6).join("\n"))) break; out.push(next); }
  return out;
}

/** A table of the industry chapter that ranks this company among others, by share. "Company D" is a rival without a name. */
const ranked = (p: Page) => pageText(p).split("\n").filter((l) => /^\s*\d{1,2}\.?\s+\S.*\d(\.\d+)?\s?%/.test(l)).length >= 3 && /^\s*\d{1,2}\.?\s+((the|our) (company|group|issuer)\b|(company|group|issuer)\b(?! ([a-z]{1,2}|\d)\b))/im.test(pageText(p));

/** Printed amounts and percentages: a page of the risk chapter without any says what every issuer says. */
const figures = (p: Page) => (flat(p).match(/(RMB|HK\$|US\$|EUR|€) ?\d[\d,.]*|\d\s?%/g) ?? []).length;

const SIZE = /market capitali[sz]ation[^%]{0,200}HK\$ ?[\d,.]+/i;
/** The first page of a section with this heading, and the page after it. */
const section = (pool: Page[], heading: RegExp) => { const i = pool.findIndex((p) => heading.test(pageText(p))); return i < 0 ? [] : pool.slice(i, i + 2); };
const BREACHES = /^\s*(legal proceedings and )?(historical |past |material )?non-?compliances?( matters?| incidents?)?\s*$/im;
const INVESTORS = /^\s*(\(?[a-z0-9]{1,3}[.)]\s*)?(information|background|details) (about|on|regarding|relating to|of) (the |our )?(key |major |principal |existing )*pre-IPO investors?\s*$/im;

export type Pick = { task: TaskKey; pages: Page[]; chars: number; dropped: number };

/** Which pages each task reads. Pages are kept in order; when over budget the least relevant go first. */
export function pick(task: TaskKey, pages: Page[], ch: Chapter[]): Pick {
  const uniq = (a: Page[]) => [...new Set(a)].sort((p, q) => p.n - q.n);
  let sel: Page[] = [];
  let rank: (p: Page) => number = () => 0;
  /** The first page of these chapters that meets every test. */
  const one = (keys: ChapterKey[], ...tests: (RegExp | ((p: Page) => boolean))[]) => inChapter(pages, ch, ...keys).filter((p) => tests.every((t) => (typeof t === "function" ? t(p) : t.test(flat(p))))).slice(0, 1);
  if (task === "profile") {
    const size = one(["summary"], SIZE, (p) => /^\s*(global )?offering statistics/im.test(pageText(p)));
    // the opening of the business chapter ranks the company in its main product; the summary often gives the flattering total only
    const opening = [
      ...inChapter(pages, ch, "business").slice(0, 3), ...inChapter(pages, ch, "history").slice(0, 1),
      // the sponsors by their legal names; for a company already listed at home, its code there and how much of it the new shares are
      ...one(["parties"], /\b(sole|joint) sponsors?\b/i), ...one(["definitions"], /\bA Shares?\b/, /stock code:? ?\d{6}|\b\d{6}\.S[HZ]\b/i), ...one(["history", "capital"], /\bA Shares?\b|\bNEEQ\b/, /public float/i),
      // what the shares cost at home beside the offer price, and whether shares quoted elsewhere stay so
      ...one(["structure"], near`(discount|premium)…{0,160}(market|closing) price…{0,20}\bA Shares`), ...one(["history"], /\bcontinue to (be |remain )?(quoted|listed)\b/i),
      // through which channel it sells, and how many customers it has
      ...one(["business", "financial"], CHANNEL, totals), ...one(["business", "financial"], COUNTS),
      // offering statistics close the summary, where a long one is cut
      ...(size.length ? size : one(["summary"], SIZE)),
      // "first among local suppliers" in the summary is third in the full table of the industry chapter
      ...inChapter(pages, ch, "industry").filter(ranked).slice(0, 6),
    ];
    sel = [...inChapter(pages, ch, "cover").slice(0, 3), ...inChapter(pages, ch, "timetable").slice(0, 3), ...inChapter(pages, ch, "summary"), ...opening];
    const keep = new Set(opening);
    rank = (p) => (keep.has(p) ? 1e6 : -p.n); // drop from the end of the summary first
  } else if (task === "revenue") {
    const pool = inChapter(pages, ch, "summary", "business", "financial"), report = inChapter(pages, ch, "accountants");
    const m = best(REVENUE.filter((t) => !t.notes), pool, 3), add = (p: Page, s: number) => m.set(p, (m.get(p) ?? 0) + s);
    for (const [p, s] of best(REVENUE.filter((t) => t.notes), report, 3)) add(p, s);
    for (const who of ["customer", "supplier"] as const) for (const p of listed(inChapter(pages, ch, "business", "financial"), who)) add(p, 4);
    rank = (p) => (m.get(p) ?? 0) - p.n / 10_000;
    sel = [...m.keys()];
  } else if (task === "statements") {
    const ratios = inChapter(pages, ch, "summary", "financial").filter((p) => /(key )?financial ratios/i.test(flat(p)) && /%/.test(flat(p))).slice(0, 2);
    const terms = inChapter(pages, ch, "financial").filter((p) => /\b(gearing|current|quick) ratio\b[^.]{0,60}\b(calculated|equals?|represents?|divided|defined)\b/i.test(flat(p))).slice(0, 1);
    const days = (what: RegExp) => inChapter(pages, ch, "financial").filter((p) => what.test(flat(p)) && /\btable\b/i.test(flat(p))).slice(0, 2);
    // what moved the profit: the paragraphs headed "Profit for the Year", and the adjusted figure if there is one
    const why = inChapter(pages, ch, "financial").filter((p) => /^\s*(net )?(profit|loss)( [a-z/()-]+){0,6} for the year(\/period)?:?\s*(as a result|$)/im.test(pageText(p))).slice(0, 2);
    // the line itself with its amounts; the reconciliation may start a page earlier
    const adjusted = inChapter(pages, ch, "summary", "financial").filter((p) => /adjusted (net )?(profit|loss|income|earnings)[^\d%]{0,90}(\(?[\d,]{4,}\)?\s+){2}/i.test(flat(p))).slice(0, 1);
    // the margin of every period stands in the table by product; an impairment that jumped is told beside it
    const margin = one(["financial"], /gross (profit )?margin/i, (p) => pageText(p).split("\n").some((l) => /^\s*(total|overall)\b/i.test(l) && !/\b100(\.0+)?\b/.test(l) && (l.match(/\(?[\d,]{4,}\)?\s+\(?\d{1,3}\.\d+\)?\s?%?(?=\s|$)/g) ?? []).length >= 3));
    const losses = inChapter(pages, ch, "financial").filter((p) => near`impairment…{0,120}(increased|decreased|rose)…{0,60}from RMB`.test(flat(p))).slice(0, 2);
    sel = [...statementPages(pages, ch), ...ratios, ...terms, ...margin, ...losses, ...days(/(receivables?|average) turnover days/i), ...days(/inventor(y|ies) turnover days/i), ...why.flatMap((p) => [pages[p.n - 2], p]), ...adjusted];
  } else if (task === "risks") {
    // the chapter opens with a list of the agreements; the amounts are further in, under "annual caps"
    const chapter = inChapter(pages, ch, "connected");
    const caps = chapter.slice(1).filter((p) => /annual caps?/i.test(flat(p)) && /(RMB|HK\$|US\$) ?[\d,.]+/.test(flat(p)));
    // whether independent shareholders have a say: "fully exempt", "partially exempt", "non-exempt"
    const classes = chapter.filter((p) => /\b(fully|partially|non)[- ]exempt\b/i.test(flat(p))).slice(0, 3);
    const connected = uniq([...chapter.slice(0, 1), ...caps.slice(0, 6), ...(caps.length ? [] : chapter.slice(1, 4)), ...classes]);
    // the results since the last accounting date: the tables follow their heading, up to the end of the chapter
    const fin = inChapter(pages, ch, "financial"), news = fin.filter((p) => /^\s*(recent developments?|subsequent (events?|developments?)|(summary of )?(our )?unaudited (?!pro forma)[a-z ]{0,40}financial (statements|information|results) (for|as))/im.test(pageText(p))).slice(0, 3), last = news.at(-1)?.n ?? 1e9;
    const tables = fin.filter((p) => p.n > last && p.n <= last + 3 && /\bmonths ended\b/i.test(flat(p)) && /\bunaudited\b/i.test(flat(p)));
    // the summary prints the operating figures, recent trading, breaches and disputes in short form
    const recent = [...inChapter(pages, ch, "summary").slice(1), ...news, ...tables, ...section(inChapter(pages, ch, "business"), BREACHES)];
    const facts = [
      ...best(TROUBLE, inChapter(pages, ch, "business", "financial"), 3).keys(),
      ...one(["history"], near`\b(obliged|obligated|required|undertaken|agreed) to (acquire|repurchase|purchase|redeem|buy)\b…{0,200}\b(before|by|no later than|within)\b`, /non-?controlling|minority|equity interests? held by/i),
    ];
    const risk = inChapter(pages, ch, "risk"), first = risk[0]?.n ?? 0;
    // a very long summary must not push out the risk chapter altogether
    const told = [...risk].sort((a, b) => figures(b) - figures(a)).slice(0, 4);
    const keep = new Set([...recent, ...facts, ...connected, ...told]);
    sel = [...keep, ...risk];
    // a page between two chosen ones finishes what the one starts and the other ends
    sel.push(...pages.filter((p) => !keep.has(p) && keep.has(pages[p.n - 2]) && keep.has(pages[p.n]) && ch.some((c) => c.from < p.n && c.to > p.n)));
    // the chapter opens with what the company thinks matters most, but a page without a figure proves nothing
    rank = (p) => (keep.has(p) ? 1e6 + figures(p) : 2 * Math.min(figures(p), 12) - (risk.includes(p) ? (p.n - first) / 2 : 0));
  } else if (task === "market") {
    const comp = inChapter(pages, ch, "business", "summary").filter((p) => /^\s*(our )?compet(ition|itive landscape)\s*$/im.test(pageText(p))).slice(0, 3);
    sel = [...inChapter(pages, ch, "industry"), ...comp];
    rank = (p) => score(p, [[/compet/i, 3], [/rank/i, 3], [/market share/i, 3], [/Company A\b/, 4]]) - p.n / 10_000;
  } else {
    // stakes before and after the offering stand in up to three chapters, depending on the filing
    const holders = [...inChapter(pages, ch, "controlling").slice(0, 1), ...stakes(inChapter(pages, ch, "history"))];
    // who the holders are: the page that introduces the founder
    const board = inChapter(pages, ch, "directors"), chair = board.filter((p) => /\bfounders?\b|controlling shareholders?/i.test(flat(p)));
    const founder = (chair.length ? chair : board.filter((p) => /\bchair(man|woman|person)\b/i.test(flat(p)))).slice(0, 1);
    // what the last investors before the offering paid, and how long they are locked in: the end of the table of earlier rounds
    const history = inChapter(pages, ch, "history"), rounds = history.filter((p) => /%/.test(drawn(p)) && /\bdiscount\b[^.]{0,40}\b(offer price|issue price|mid-?point|low[- ]end)/i.test(drawn(p))).slice(-2);
    const locked = rounds.length ? history.filter((p) => /lock-?up|prohibited from (disposing|transferring)|not (dispose|transfer)/i.test(flat(p)) && /\b(\d{1,2}|six|twelve|eighteen)[- ]months?\b|\b(one|1)[- ]year\b/i.test(flat(p))).slice(0, 2) : [];
    // the law of the PRC locks in every earlier shareholder for a year: it stands in the chapter on share capital
    const year = rounds.length ? one(["capital"], /\bone[- ]year from\b/i, /transfer/i) : [];
    // who stands behind the funds, and the combined stake of those in control, which the shareholder pages give in parts
    const behind = section(history, INVESTORS), together = one(["risk"], near`(controlling shareholders?|single largest (group of )?shareholders?)…{0,300}\d{1,2}(\.\d+)?%`);
    sel = [...inChapter(pages, ch, "proceeds"), ...inChapter(pages, ch, "shareholders"), ...holders, ...founder, ...rounds, ...locked, ...year, ...behind, ...together, ...inChapter(pages, ch, "cornerstone")];
    // long plans for the use of proceeds go before a page that alone answers a question
    const keep = new Set([...inChapter(pages, ch, "shareholders").slice(0, 3), ...holders, ...rounds, ...locked, ...year, ...together]);
    rank = (p) => (keep.has(p) ? 9 : 0) + score(p, [[/table/i, 1], [/Cornerstone Investor/i, 2], [/%/, 2], [/net proceeds/i, 2], [/subscription amount|investment amount/i, 4]]) - p.n / 10_000;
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
