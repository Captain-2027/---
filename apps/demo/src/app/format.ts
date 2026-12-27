import type { Period } from "../core/schema.ts";
import { num } from "../core/num.ts";
import type { Lang } from "../core/prompts.ts";

export type Loc = { zh?: string; en?: string };
/** A live analysis is made in one language; the other falls back to it. */
export const loc = (x: Loc | null | undefined, lang: Lang): string => (x ? x[lang] ?? x.zh ?? x.en ?? "" : "");

/** A capital at the start of a line that stands by itself. */
export const upper = (s: string) => (/^[a-z]/.test(s) ? s[0].toUpperCase() + s.slice(1) : s);

const MINUS = "−";
export const signed = (n: number, d = 1) => `${n > 0 ? "+" : n < 0 ? MINUS : ""}${Math.abs(n).toFixed(d)}`;
const trim = (n: number, d: number) => n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

const CUR: Record<string, { zh: string; en: string }> = {
  RMB: { zh: "元", en: "RMB" }, CNY: { zh: "元", en: "RMB" }, HKD: { zh: "港元", en: "HK$" }, USD: { zh: "美元", en: "US$" },
};
export const currency = (c: string) => {
  const k = c.toUpperCase().replace(/[^A-Z]/g, "");
  return /HK/.test(c.toUpperCase()) ? "HKD" : /US/.test(c.toUpperCase()) ? "USD" : k === "CNY" || k === "RMB" ? "RMB" : k;
};

/** An amount given in millions, in the three parts a reader sees: currency, number, unit. `like` is the amount that sets the unit. */
function parts(million: number, cur: string, lang: Lang, like?: number): [string, string, string] {
  const c = CUR[currency(cur)] ?? { zh: ` ${cur}`, en: `${cur} ` }, a = Math.abs(million), size = like ?? a;
  if (lang === "zh") return size >= 100 ? ["", trim(a / 100, size >= 1000 ? 1 : 2), ` 亿${c.zh}`] : ["", trim(a * 100, 0), ` 万${c.zh}`];
  return size >= 1000 ? [c.en, trim(a / 1000, size >= 10_000 ? 1 : 2), "bn"] : [c.en, trim(a, size >= 100 ? 0 : 1), "m"];
}
/** An amount as a reader would say it: 655.9 亿元, RMB65.6bn. Always without a sign unless `sign` is set. */
export const money = (million: number, cur: string, lang: Lang, sign = false, like?: number): string => `${sign && million < 0 ? MINUS : ""}${parts(million, cur, lang, like).join("")}`;
/** One unit for amounts that are read together, set by the largest. None when it would make the smallest unreadable. */
export function together(xs: (number | null)[], lang: Lang): number | undefined {
  const v = xs.filter((x): x is number => !!x).map(Math.abs);
  return v.length > 1 && Math.min(...v) >= (lang === "zh" ? 10 : 100) ? Math.max(...v) : undefined;
}
/** Printed amounts said the reader's way: "HK$3,118.1 million" is 31.2 亿港元, and "HK$76,531.1 million to HK$76,834.4 million" is 765.3–768.3 亿港元. */
export function amountText(text: string, lang: Lang, like?: number): string {
  const cur = String.raw`(HK\$|US\$|RMB|HKD|USD)`, n = String.raw`\s?([\d,]+(?:\.\d+)?)(?:\s*(million|billion))?`;
  const m = text.trim().match(new RegExp(`^(?:approximately |about )?${cur}${n}(?:\\s*(?:to|and|[-–—])\\s*${cur}?${n})?$`, "i"));
  if (!m) return text;
  const at = (k: number) => { const v = num(m[k + 1])!, u = (m[k + 2] ?? (k === 1 ? m[6] : m[3]))?.toLowerCase(); return u === "billion" ? v * 1000 : u ? v : v < 1e5 ? null : v / 1e6; };
  const a = at(1), b = m[5] ? at(4) : null;
  if (a === null || (m[5] && b === null)) return text;
  if (b === null) return money(a, m[1], lang, false, like);
  const [pre, x] = parts(a, m[1], lang, like ?? Math.max(a, b)), [, y, post] = parts(b, m[4] ?? m[1], lang, like ?? Math.max(a, b));
  return `${pre}${x === y ? x : `${x}–${y}`}${post}`;
}

/** Turnover in days. Under ten the first decimal matters: 0.5 days is not one day. */
export const daysText = (n: number, lang: Lang) => `${n < 10 ? Math.round(n * 10) / 10 : Math.round(n)}${lang === "zh" ? " 天" : " days"}`;

/** Table figures in millions, brackets for negatives as in the filing. `d` is the number of decimals of the table; an amount that would read 0 keeps one. */
export function cell(million: number | null, d: number): string {
  if (million === null) return "–";
  const a = Math.abs(million), t = trim(a, a > 0 && a < 0.5 ? 1 : d);
  return million < 0 ? `(${t})` : t;
}

const month = (m: number) => ["", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][m];
const ZH_N = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一"];
/** "2025 年", "2026 年前 4 个月", "2026 年上半年". Part years that do not start in January say when they end. */
export function period(p: Pick<Period, "months" | "end">, lang: Lang): string {
  const y = p.end.slice(0, 4), m = Number(p.end.slice(5, 7));
  if (p.months === 12) return m === 12 ? (lang === "zh" ? `${y} 年` : y) : lang === "zh" ? `截至 ${y} 年 ${m} 月的财年` : `the year to ${month(m)} ${y}`;
  if (m !== p.months) return lang === "zh" ? `截至 ${y} 年 ${m} 月的 ${p.months} 个月` : `the ${p.months} months to ${month(m)} ${y}`;
  if (lang === "zh") return p.months === 6 ? `${y} 年上半年` : p.months === 3 ? `${y} 年一季度` : p.months === 9 ? `${y} 年前三季度` : `${y} 年前 ${p.months} 个月`;
  return p.months === 6 ? `the first half of ${y}` : `the first ${p.months} months of ${y}`;
}
/** Column heads: "2025", "2026 前 4 月" / "4M 2026". A year that does not end in December: "2026 财年", "2026 4–7 月" / "FY2026", "Apr–Jul 2026". */
export function short(p: Pick<Period, "months" | "end">, lang: Lang): string {
  const y = p.end.slice(0, 4), m = Number(p.end.slice(5, 7));
  if (p.months === 12) return m === 12 ? y : lang === "zh" ? `${y} 财年` : `FY${y}`;
  if (m > p.months) return lang === "zh" ? `${y} ${m - p.months + 1}–${m} 月` : `${month(m - p.months + 1).slice(0, 3)}–${month(m).slice(0, 3)} ${y}`;
  if (m < p.months) return lang === "zh" ? `${y} 至 ${m} 月的 ${p.months} 个月` : `${p.months}M to ${month(m).slice(0, 3)} ${y}`;
  if (lang === "en") return `${p.months}M ${y}`;
  return p.months === 6 && m === 6 ? `${y} 上半年` : `${y} 前 ${p.months} 月`;
}
/** The same labels from a period key such as "6M2026", for tables that carry only keys. */
const fromKey = (key: string) => {
  const m = key.match(/^(?:FY|(\d+)M)(\d{4})$/), months = m?.[1] ? Number(m[1]) : 12;
  return m && { months, end: `${m[2]}-${String(months).padStart(2, "0")}-30` };
};
const shortKey = (key: string, lang: Lang) => { const p = fromKey(key); return p ? short(p, lang) : key; };
const periodOf = (key: string, lang: Lang) => { const p = fromKey(key); return p ? period(p, lang) : key; };
/** The same two labels for tables that carry only keys: the statements know on which day a period ends. */
export const labels = (of: Period[] | undefined, key: string, lang: Lang) => { const p = of?.find((x) => x.key === key); return p ? { long: period(p, lang), short: short(p, lang) } : { long: periodOf(key, lang), short: shortKey(key, lang) }; };
export const day = (iso: string, lang: Lang) => {
  const [y, m, d] = iso.split("-").map(Number);
  return lang === "zh" ? `${y} 年 ${m} 月 ${d} 日` : `${d} ${month(m)} ${y}`;
};
export const count = (n: number, lang: Lang) => (lang === "zh" ? ZH_N[n] || String(n) : ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"][n] ?? String(n));

/** Dates as the filing prints them ("October 15, 2026", "9:00 a.m. on Monday, December 28, 2026") to ISO, or null. */
export function isoOf(text: string): string | null {
  const m = text.match(/(January|February|March|April|May|June|July|August|September|October|November|December) (\d{1,2}), ?(\d{4})/i)
    ?? text.match(/(\d{1,2}) (January|February|March|April|May|June|July|August|September|October|November|December),? (\d{4})/i);
  if (!m) return null;
  const [mon, d] = /^\d/.test(m[1]) ? [m[2], m[1]] : [m[1], m[2]];
  const i = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"].indexOf(mon.toLowerCase()) + 1;
  return `${m[3]}-${String(i).padStart(2, "0")}-${d.padStart(2, "0")}`;
}
