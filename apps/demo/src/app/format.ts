import type { Period } from "../core/schema.ts";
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

/** An amount given in millions, as a reader would say it: 655.9 亿元, RMB65.6bn. Always without a sign unless `sign` is set. */
export function money(million: number, cur: string, lang: Lang, sign = false): string {
  const c = CUR[currency(cur)] ?? { zh: ` ${cur}`, en: `${cur} ` };
  const s = sign && million < 0 ? MINUS : "", a = Math.abs(million);
  if (lang === "zh") {
    const yi = a / 100;
    if (yi >= 1) return `${s}${trim(yi, yi >= 10 ? 1 : 2)} 亿${c.zh}`;
    return `${s}${trim(a * 100, 0)} 万${c.zh}`;
  }
  if (a >= 1000) return `${s}${c.en}${trim(a / 1000, a >= 10_000 ? 1 : 2)}bn`;
  return `${s}${c.en}${trim(a, a >= 100 ? 0 : 1)}m`;
}

/** Table figures in millions, brackets for negatives as in the filing. */
export function cell(million: number | null): string {
  if (million === null) return "–";
  const a = Math.abs(million), t = trim(a, a >= 100 ? 0 : 1);
  return million < 0 ? `(${t})` : t;
}

const ZH_N = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一"];
/** "2025 年", "2026 年前 4 个月", "2026 年上半年". Part years that do not start in January say when they end. */
export function period(p: Pick<Period, "months" | "end">, lang: Lang): string {
  const y = p.end.slice(0, 4), m = Number(p.end.slice(5, 7));
  if (p.months === 12) return m === 12 ? (lang === "zh" ? `${y} 年` : y) : lang === "zh" ? `截至 ${y} 年 ${m} 月的财年` : `the year to ${month(m)} ${y}`;
  if (m !== p.months) return lang === "zh" ? `截至 ${y} 年 ${m} 月的 ${p.months} 个月` : `the ${p.months} months to ${month(m)} ${y}`;
  if (lang === "zh") return p.months === 6 ? `${y} 年上半年` : p.months === 3 ? `${y} 年一季度` : p.months === 9 ? `${y} 年前三季度` : `${y} 年前 ${p.months} 个月`;
  return p.months === 6 ? `the first half of ${y}` : `the first ${p.months} months of ${y}`;
}
/** Column heads: "2025", "2026 前 4 月" / "4M 2026". */
export function short(p: Pick<Period, "months" | "end">, lang: Lang): string {
  const y = p.end.slice(0, 4), m = Number(p.end.slice(5, 7));
  if (p.months === 12) return y;
  if (lang === "en") return `${p.months}M ${y}`;
  return p.months === 6 && m === 6 ? `${y} 上半年` : `${y} 前 ${p.months} 月`;
}
/** The same labels from a period key such as "6M2026", for tables that carry only keys. */
const fromKey = (key: string) => {
  const m = key.match(/^(?:FY|(\d+)M)(\d{4})$/), months = m?.[1] ? Number(m[1]) : 12;
  return m && { months, end: `${m[2]}-${String(months).padStart(2, "0")}-30` };
};
export const shortKey = (key: string, lang: Lang) => { const p = fromKey(key); return p ? short(p, lang) : key; };
export const periodOf = (key: string, lang: Lang) => { const p = fromKey(key); return p ? period(p, lang) : key; };
const month = (m: number) => ["", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][m];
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
