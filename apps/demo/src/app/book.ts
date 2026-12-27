import type { Analysis } from "../core/assemble.ts";
import type { Lang } from "../core/prompts.ts";
import type { Statements } from "../core/schema.ts";
import { toMillion } from "../core/num.ts";
import { type Point, type Ref, type Ratio, dateOf, latestPart, latestYear, line, openOf, printed, prior, ratios, refs, flags, type Flag } from "../core/metrics.ts";
import { words, type Words } from "./i18n.ts";
import { amountText, money, cell, labels, period, short, signed, together } from "./format.ts";

/** A figure on screen: its text, the places in the filing it comes from, and the sum behind it when we did one. `eq` is its value in full where the words or the table around it carry the sign or the unit. `id` tells two figures of one passage apart. */
export type Fig = { t: string; at: Ref[]; how?: string; eq?: string; id?: string };
/** Text with figures in it. In Chinese text "|" marks where a line may break, "¦" where it may when the phrase is too long for one. */
export type Seg = string | Fig;
type Part = "pl" | "bs" | "cf";

export const isFig = (x: Seg | null | undefined): x is Fig => typeof x === "object" && x !== null;
/** Full-width marks between Chinese characters: some answers come with "," and "(". Figures such as 1,234 and English text stay as they are. */
const wide = (t: string) => (/[\u4e00-\u9fff]/.test(t) ? t
  .replace(/([\u4e00-\u9fff\d%）”])\s*,\s*(?=[\u4e00-\u9fff“（])|([\u4e00-\u9fff）”])\s*,\s*(?=[A-Za-z\d])/g, "$1$2，")
  .replace(/([\u4e00-\u9fff\d%）”])\s*([;:])\s*(?=[\u4e00-\u9fff“（])|([\u4e00-\u9fff）”])\s*([;:])\s*(?=[A-Za-z\d])/g, (_, a, p, c, q) => `${a ?? c}${(p ?? q) === ";" ? "；" : "："}`)
  .replace(/([\u4e00-\u9fff\d%])\s*\(([^()]*)\)/g, (x, a, y) => (/[\u4e00-\u9fff]/.test(a + y) ? `${a}（${y}）` : x)) : t);
/** Space between Chinese and Latin, the same everywhere, whatever the source did. A number holds on to its unit, and one before 亿 is cut to the digits our own figures have: 354.314 亿元 reads 354.3. */
export const air = (t: string) => wide(t).replace(/([\d,]*\d\.\d{2,})(?= ?亿)/g, (x) => { const v = Number(x.replaceAll(",", "")), d = v >= 10 ? 1 : 2; return (Math.round(v * 10 ** d + 1e-6) / 10 ** d).toLocaleString("en-US", { minimumFractionDigits: Math.min(d, 1), maximumFractionDigits: d }); }).replace(/([\u4e00-\u9fff])(?=[A-Za-z0-9$])/g, "$1 ").replace(/([A-Za-z0-9%+])(?=[\u4e00-\u9fff])/g, "$1 ")
  .replace(/(\d) (?=[亿万千年月日元港美倍天个家项股部款台次名位份只支人条颗套处周岁吨米]|百万|平方米|小时|million\b|billion\b)/g, "$1\u00a0").replace(/第 (?=\d)/g, "第\u00a0").replace(/\b(Company|Competitor|Peer|Customer|Supplier) (?=[A-Z]\d?\b)/g, "$1\u00a0").replace(/ {2,}/g, " ");

/** Reads the analysis and writes figures. All wording that depends on a number is made here, by code. */
export class Book {
  A: Analysis; lang: Lang; w: Words;
  S: Statements | undefined; y = -1; h = -1;
  R: Ratio[] = []; F: Flag[] = [];
  constructor(A: Analysis, lang: Lang) {
    this.A = A; this.lang = lang; this.w = words[lang];
    this.S = A.raw.statements;
    if (this.S) { this.y = latestYear(this.S); this.h = latestPart(this.S); this.R = ratios(this.S); }
    this.F = flags(A.raw);
  }
  get zh() { return this.lang === "zh"; }
  get mul() { return toMillion(this.S?.unit ?? ""); }
  val(part: Part, key: string, i: number): number | null { return i < 0 ? null : line(this.S, part, key)[i] ?? null; }
  period(i: number) { return this.S?.periods[i] ? period(this.S.periods[i], this.lang) : ""; }
  /** Labels for a table that carries only keys such as "4M2026". */
  labels(key: string) { return labels(this.S?.periods, key, this.lang); }
  short(i: number) { return this.S?.periods[i] ? short(this.S.periods[i], this.lang) : ""; }
  /** Balance sheet dates: "2025 年末", "2026 年 4 月末". */
  date(i: number) {
    const e = this.S!.dates[i].end, y = e.slice(0, 4), m = Number(e.slice(5, 7));
    return this.zh ? (m === 12 ? `${y} 年末` : `${y} 年 ${m} 月末`) : m === 12 ? `End ${y}` : `${["", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m]} ${y}`;
  }

  /** 655.9 亿元 / RMB65.6bn. `abs` drops the sign where the words around it say loss or outflow; `beside` names the periods it is read with, for one unit. */
  amount(part: Part, key: string, i: number, abs = false, beside: number[] = []): Fig | null {
    const v = this.val(part, key, i), like = together(beside.map((j) => { const x = this.val(part, key, j); return x === null ? null : x * this.mul; }), this.lang);
    return v === null ? null : { t: money(v * this.mul, this.S!.currency, this.lang, !abs, like), at: refs(this.S!, part, key, i) };
  }
  /** Decimals for a whole statement, so that digits stand under digits: none once an amount reaches a thousand million. */
  digits(part: Part) { return Math.max(0, ...(this.S?.[part] ?? []).flatMap((r) => line(this.S, part, r.key).map((v) => Math.abs(v ?? 0) * this.mul))) >= 1000 ? 0 : 1; }
  /** Table figure in millions. */
  cell(part: Part, key: string, i: number): Fig | null {
    const v = this.val(part, key, i);
    return v === null ? null : { t: cell(v * this.mul, this.digits(part)), eq: money(v * this.mul, this.S!.currency, this.lang, true), at: refs(this.S!, part, key, i) };
  }
  private two(part: Part, key: string, i: number) {
    const j = this.S ? prior(this.S, i) : -1;
    const a = this.val(part, key, i), b = this.val(part, key, j);
    if (a === null || b === null || !b) return null;
    const S = this.S!, at = [...refs(S, part, key, i), ...refs(S, part, key, j)];
    return { a, b, j, at, how: `${printed(S, part, key, i)} ÷ ${printed(S, part, key, j)} − 1` };
  }
  /** Change on the same period a year earlier: "−4.5%", or the word that fits when the sign changes. */
  change(part: Part, key: string, i: number): Fig | null {
    const x = this.two(part, key, i); if (!x) return null;
    const w = this.w, flow = part === "cf", S = this.S!;
    const both = `${printed(S, part, key, x.j)} → ${printed(S, part, key, i)}`;
    if (x.a >= 0 && x.b < 0) return { t: flow ? w.turnedPos : w.turnedProfit, at: x.at, how: both };
    if (x.a < 0 && x.b > 0) return { t: flow ? w.turnedNeg : w.turnedLoss, at: x.at, how: both };
    const p = (x.a / x.b - 1) * 100;
    // more than fourfold reads better as a multiple
    if (p > 300) return { t: x.a < 0 ? w.grownTo((x.a / x.b).toFixed(1)) : w.risenTo((x.a / x.b).toFixed(1)), at: x.at, how: x.how.replace(/ − 1$/, "") };
    if (x.a < 0) return { t: `${p > 0 ? w.widened : w.narrowed} ${Math.abs(p).toFixed(1)}%`, at: x.at, how: x.how };
    return { t: `${signed(p)}%`, at: x.at, how: x.how };
  }
  /** The bare rate for a sentence that says up or down itself. Null when a rate would mislead (sign change, more than fourfold). */
  rate(part: Part, key: string, i: number): { up: boolean; fig: Fig } | null {
    const x = this.two(part, key, i); if (!x || (x.a < 0) !== (x.b < 0)) return null;
    const p = (x.a / x.b - 1) * 100;
    return Math.abs(p) > 300 ? null : { up: p > 0, fig: { t: `${Math.abs(p).toFixed(1)}%`, eq: `${signed(p)}%`, at: x.at, how: x.how } };
  }
  ratio(key: Ratio["key"]) { return this.R.find((r) => r.key === key); }
  /** A ratio as a figure, with the sum behind it when the filing does not print it. */
  ratioFig(r: Ratio | undefined, i: number): Fig | null {
    const p = r?.points[i];
    if (!r || !p || p.value === null) return null;
    return { t: this.pointText(p, r.unit), at: p.refs, how: p.printed ? undefined : this.how(r.key, i) };
  }
  pointText(p: Point, unit: Ratio["unit"]) {
    const v = p.value!, s = `${v < 0 ? "−" : ""}${Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: unit === "days" && Number.isInteger(v) ? 0 : 1, maximumFractionDigits: 1 })}`;
    return unit === "%" ? `${s}%` : s;
  }
  private how(key: Ratio["key"], i: number): string | undefined {
    const S = this.S!, P = (part: Part, k: string, n: number) => printed(S, part, k, n) ?? "", d = dateOf(S, i), o = openOf(S, i), rev = P("pl", "revenue", i);
    if (key === "gross_margin") return `${P("pl", "gross_profit", i)} ÷ ${rev}`;
    if (key === "net_margin") return `${P("pl", "profit", i)} ÷ ${rev}`;
    if (key === "growth") return `${rev} ÷ ${P("pl", "revenue", prior(S, i))} − 1`;
    if (key === "roe") return `${P("pl", "profit", i)} ÷ ((${P("bs", "total_equity", o)} + ${P("bs", "total_equity", d)}) ÷ 2)`;
    if (key === "liabilities") {
      const sum = (a: string, b: string, c: string) => (P("bs", a, d) ? P("bs", a, d) : `(${P("bs", b, d)} + ${P("bs", c, d)})`);
      return `${sum("total_liabilities", "current_liabilities", "noncurrent_liabilities")} ÷ ${sum("total_assets", "current_assets", "noncurrent_assets")}`;
    }
    const mean = (k: string) => (P("bs", k, o) ? `(${P("bs", k, o)} + ${P("bs", k, d)}) ÷ 2` : P("bs", k, d)), days = Math.round(S.periods[i].months * 365 / 12);
    if (key === "receivable_days") return `${mean("receivables")} ÷ ${rev} × ${days}`;
    if (key === "inventory_days") return `${mean("inventories")} ÷ ${P("pl", "cost", i)} × ${days}`;
    return undefined;
  }
  /** Change of a margin in points. */
  points(key: Ratio["key"], i: number): Fig | null {
    const r = this.ratio(key), j = this.S ? prior(this.S, i) : -1, a = r?.points[i], b = r?.points[j];
    if (!a || !b || a.value === null || b.value === null) return null;
    return { t: `${signed(a.value - b.value)} ${this.w.points}`, at: [...a.refs, ...b.refs], how: `${this.pointText(a, "%")} − ${this.pointText(b, "%")}` };
  }
  /** Printed text such as "HK$3,118.1 million" said the reader's way. Keeps the place it was printed. */
  said(text: string, c: number | undefined, k?: number): Fig {
    return { t: this.amountText(text), at: c === undefined ? [] : [{ c, k }] };
  }
  amountText(text: string, like?: number): string { return amountText(text, this.lang, like); }
}
