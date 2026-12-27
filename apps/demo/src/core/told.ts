import type { Page } from "./types.ts";

const UNIT: Record<string, number> = { thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12, 万: 1e4, 百万: 1e6, 千万: 1e7, 亿: 1e8, 万亿: 1e12 };
const WORDS = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(" ");
const MONTH = "January|February|March|April|May|June|July|August|September|October|November|December";

export type Told = { t: string; v: number; tol: number; pct: boolean };
/**
 * The figures of a sentence in full: "RMB32.6 million" and "3,260万元" are the same. Years, dates, stock codes, rule numbers
 * and counts below ten are left out: filings write them in many ways, and they are not what goes wrong.
 */
export function told(s: string): Told[] {
  const out: Told[] = [], ms = [...s.matchAll(/(?<![A-Za-z\d.,/-])(?:RMB|CNY|USD|HKD|EUR|HK\$|US\$|[$€£])?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)(?!\d)\s*(万亿|百万|千万|万|亿|thousand|million|billion|trillion)?\s*([%％])?/giu)];
  // "HK$4.5, 5.0 and 6.0 million": the unit stands once, behind the last
  for (let i = ms.length - 2; i >= 0; i--) {
    const a = ms[i], b = ms[i + 1], between = s.slice(a.index! + a[0].trimEnd().length, b.index!);
    if (!a[2] && !a[3] && (b[2] || b[3]) && a[1].includes(".") && /^\s*(?:,|、|,?\s*(?:and|or|to)|和|及|或|至|[–-])\s*$/.test(between)) { a[2] = b[2]; a[3] = b[3]; }
  }
  for (const m of ms) {
    const [, digits, unit, pct] = m, end = m.index! + m[0].trimEnd().length, after = s.slice(end), before = s.slice(0, m.index!);
    const n = Number(digits.replace(/,/g, "")), whole = !digits.includes(".");
    if (!unit && !pct) {
      if (/^[A-Za-z]/.test(after) || /^\s*[年月日]/.test(after) || new RegExp(`^\\s*(${MONTH})\\b`).test(after) || new RegExp(`\\b(${MONTH})\\s*$`).test(before)) continue;
      // "2025", "688036", "Rule 8.05(1)", "第8.05条", "Chapter 18C"
      if (whole && (n < 10 || (n >= 1000 && !digits.includes(",")))) continue;
      if (/(Rules?|Chapters?|Sections?|Notes?|第|章|代[号碼码][:：]?)\s*$/i.test(before) || /^\s*(条|章|\()/.test(after)) continue;
    }
    const by = unit ? UNIT[unit.toLowerCase()] : 1, places = digits.split(".")[1]?.length ?? 0;
    // "RMB54.0 million" becomes 5,400万: the last digit is no more exact than the one it comes from
    const step = unit === "万" && whole && n % 10 === 0 ? 10 : 10 ** -places;
    out.push({ t: m[0].trim(), v: n * by, tol: 0.51 * step * by, pct: !!pct });
  }
  return out;
}

const seen = new WeakMap<Page, number[]>();
/** Every number printed on a page, also those in words up to twenty. */
function printed(p: Page): number[] {
  let n = seen.get(p);
  if (!n) {
    const t = p.items.map((i) => i.s).join(" ");
    n = [...t.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((m) => Number(m[0].replace(/,/g, ""))).concat([...t.toLowerCase().matchAll(/\b[a-z]+\b/g)].map((m) => WORDS.indexOf(m[0])).filter((x) => x > 0));
    seen.set(p, n);
  }
  return n;
}

/** The figures of a sentence that stand on none of its pages, as told. A table may print them in thousands, millions or billions. */
export function loose(s: string, pages: Page[]): string[] {
  const have = pages.flatMap(printed);
  return told(s).filter((f) => !have.some((x) => (f.pct ? [1] : [1, 1e3, 1e6, 1e9]).some((k) => Math.abs(x * k - f.v) <= f.tol))).map((f) => f.t);
}

/** The same for an answer with [1] marks. A figure that the answer says it has calculated is not looked for. */
export const looseIn = (answer: string, pages: Page[]): string[] =>
  answer.split(/(?<=[。；;\n])|(?<=\.) /).flatMap((s) => (/计算|算得|calculat/i.test(s) ? [] : loose(s.replace(/\[\d+\]/g, " "), pages)));
