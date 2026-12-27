import type { Raw, Split } from "../core/schema.ts";
import type { Flag, Point } from "../core/metrics.ts";
import { LIMITS, latestPart, latestYear, line, prior, printed, refs } from "../core/metrics.ts";
import { inMillion, num } from "../core/num.ts";
import type { Book, Fig, Seg } from "./book.ts";
import type { View } from "./i18n.ts";
import type { Lang } from "../core/prompts.ts";
import { amountText, daysText, loc, money, isoOf, day, count, signed } from "./format.ts";

/**
 * The sentence at the top of each view. Written by code from proven figures, so it cannot say anything the filing does not.
 * "|" marks where a Chinese line may break, "¦" where it may only if the phrase does not fit on one line.
 */
const lower = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
/** Places that take an article in a sentence. */
const the = (s: string) => (/^(PRC|U\.?S\.?A?\.?$|U\.?K\.?$|UAE|EU$|European Union|United |Netherlands|Philippines|Americas|Middle East|Chinese Mainland|Mainland |Rest of |Asia[- ]Pacific)/i.test(s) ? `the ${s.replace(/^Rest /, "rest ")}` : s);
const an = (s: string) => (/^[aeiou]/i.test(s) ? "An" : "A");
type C = { c?: number };

/** A company before its first sale: neither the revenue tables nor the income statement show any. */
export const noRevenue = (b: Book) => { const R = b.A.raw.revenue; return !!b.S && !!R && !R.by_product && !R.by_region && !R.customers.top5.length && b.val("pl", "revenue", b.y) === null; };

type Row = Split["rows"][number];
/** The largest line of a breakdown in the latest full year. When one line is nearly everything, the largest line inside it says more; `of` is then the line it belongs to. */
export function top(s: Split | null | undefined, periods: string[]): { i: number; row: Row; fig: Fig; of?: Row } | null {
  if (!s) return null;
  const i = periods.reduce((b, p, n) => (p.startsWith("FY") ? n : b), -1);
  const best = (rows: Split["rows"]) => rows.map((row) => ({ row, fig: share(s, row, i) })).filter((x) => x.fig).sort((a, b) => num(b.fig!.t)! - num(a.fig!.t)!)[0];
  const main = best(s.rows.filter((r) => !r.sub));
  if (!main) return null;
  const at = s.rows.indexOf(main.row), end = s.rows.findIndex((r, n) => n > at && !r.sub), under = num(main.fig!.t)! >= 90 ? best(s.rows.slice(at + 1, end < 0 ? undefined : end)) : undefined;
  return { i, row: (under ?? main).row, fig: (under ?? main).fig!, of: under && main.row };
}
/** The name of that line. "消费应用" says nothing without the product it is an application of; "智能手机" needs no "手机" beside it. */
export function named(t: { row: Row; of?: Row }, lang: Lang): string {
  const n = loc(t.row.name, lang), p = t.of ? loc(t.of.name, lang) : "";
  if (!p) return n;
  const alike = lang === "zh" ? [...p].some((_, i) => /^[\u4e00-\u9fff]{2}$/.test(p.slice(i, i + 2)) && n.includes(p.slice(i, i + 2)))
    : p.toLowerCase().split(/[^a-z]+/).some((x) => x.length > 3 && n.toLowerCase().includes(x.replace(/s$/, "")));
  return alike ? n : lang === "zh" ? `${p}（${n}）` : `${p} (${lower(n)})`;
}
/** A line's share of revenue: as printed, else worked out from the two amounts. */
export function share(s: Split, r: Split["rows"][number] & C, i: number): Fig | null {
  const v = num(r.pct[i]);
  if (v !== null) return { t: `${v.toFixed(1)}%`, at: r.c === undefined ? [] : [{ c: r.c, k: i, pct: true }] };
  const a = num(r.values[i]), t = num(s.total?.values[i]), tc = (s.total as C | null)?.c;
  if (a === null || !t) return null;
  return { t: `${((a / t) * 100).toFixed(1)}%`, at: [r.c, tc].flatMap((c) => (c === undefined ? [] : [{ c, k: i }])), how: `${r.values[i]} ÷ ${s.total.values[i]}` };
}
const pctFig = (x: ({ pct: string } & C) | undefined): Fig | null => {
  const v = num(x?.pct);
  return v === null || !x ? null : { t: `${v.toFixed(1)}%`, at: x.c === undefined ? [] : [{ c: x.c }] };
};

export function say(view: View, b: Book): Seg[] {
  const r = b.A.raw, zh = b.zh, L = (x: any) => loc(x, b.lang);
  if (view === "company") {
    const kind = r.profile?.kind ? L(r.profile.kind) : "", rev = b.amount("pl", "revenue", b.y), t = top(r.revenue?.by_product, r.revenue?.periods ?? []);
    const out: Seg[] = [];
    if (kind) out.push(zh ? `一家${kind}。|` : `${an(kind)} ${kind}. `);
    if (rev) out.push(...(zh ? [`${b.period(b.y)}收入 `, rev] : [`Revenue was `, rev, ` in ${b.period(b.y)}`]));
    if (rev && t) out.push(...(zh ? [`，|`, t.fig, ` 来自${named(t, b.lang)}`] : [`, `, t.fig, ` of it from ${lower(named(t, b.lang))}`]));
    if (rev) out.push(zh ? `。` : `.`);
    else if (noRevenue(b)) out.push(zh ? `还没有收入。` : `No revenue yet.`);
    if (!out.length && r.profile?.what) out.push(L(r.profile.what));
    return out;
  }
  if (view === "earns") {
    const R = r.revenue; if (!R) return [];
    const p = top(R.by_product, R.periods), g = top(R.by_region, R.periods), i = (p ?? g)?.i, key = i === undefined ? R.customers.top5.at(-1)?.period : R.periods[i];
    const c = pctFig(R.customers.top5.find((x) => x.period === key) as any), Y = key ? b.labels(key).long : "";
    const out: Seg[] = [];
    if (p) out.push(...(zh ? [`${Y} `, p.fig, ` 的收入¦来自${named(p, b.lang)}`] : [`In ${Y}, `, p.fig, ` of revenue came from ${lower(named(p, b.lang))}`]));
    if (g) out.push(...(zh ? [p ? `，|` : `${Y} `, g.fig, p ? ` 来自${L(g.row.name)}` : ` 的收入¦来自${L(g.row.name)}`] : [p ? ` and ` : `In ${Y}, `, g.fig, p ? ` from ${the(L(g.row.name))}` : ` of revenue came from ${the(L(g.row.name))}`]));
    if (p || g) out.push(zh ? `。|` : `. `);
    else if (noRevenue(b)) return [zh ? "公司还没有收入。" : "The company has no revenue yet."];
    if (c) out.push(...(zh ? [`${p || g ? "" : Y}前五大客户占 `, c, `。`] : [`The five largest customers brought `, c, p || g ? `.` : ` in ${Y}.`]));
    return out;
  }
  if (view === "results") return results(b);
  if (view === "watch") {
    const on = b.F.filter((f) => f.level === "high" || f.level === "watch").slice(0, 3);
    if (!on.length) return [zh ? `${count(b.F.length, "zh")}项检查¦都没有异常。` : "None of the checks raised a flag."];
    // clauses about the same time stand together, and the time is said once
    const runs: Clause[][] = [];
    for (const c of on.map((f) => flagSays(f, b))) { const r = runs.find((x) => c.when && x[0].when === c.when); if (r) r.push(c); else runs.push([c]); }
    const out = runs.flatMap((r, i): Seg[] => {
      const { when, at } = r[0], body = r.flatMap((c, k): Seg[] => [...(k ? [zh ? `，|` : k === r.length - 1 ? ` and ` : `, `] : []), ...c.say]);
      return [...(i ? [zh ? `；|` : `; `] : []), ...(zh && when ? [when] : []), ...body, ...(!zh && when ? [` ${at} ${when}`] : [])];
    });
    return [...(zh ? out : cap(out)), zh ? "。" : "."];
  }
  if (view === "rivals") return rivals(r.market, b);
  const D = r.deal, out: Seg[] = [];
  const net = r.profile?.offer.find((o) => o.key === "net_proceeds") as any, use = [...(D?.uses ?? [])].filter((u) => num(u.pct) !== null).sort((x, y) => num(y.pct)! - num(x.pct)!)[0] as any;
  if (net) out.push(...(zh ? [`所得款项净额 `, b.said(net.value, net.c)] : [`It raises `, b.said(net.value, net.c), ` net`]));
  if (use) out.push(...(zh ? [out.length ? `，|` : ``, { t: use.pct, at: [{ c: use.c }] }, ` 用于¦${L(use.what)}`] : [out.length ? `, ` : ``, { t: use.pct, at: [{ c: use.c }] }, ` for ${lower(L(use.what))}`]));
  if (out.length) out.push(zh ? `。|` : `. `);
  const T = D?.total as any, sum = offerShare(D), all = T && committed(D!, b);
  if (D?.investors.length && T) {
    out.push(...(zh ? [`基石投资者认购 `, all] : [`Cornerstone investors take `, all]));
    if (sum) out.push(...(zh ? [`，|占发售股份 `, sum] : [`, or `, sum, ` of the offer`]));
    out.push(zh ? `。` : `.`);
  }
  return out;
}
const cap = (p: Seg[]): Seg[] => (typeof p[0] === "string" ? [p[0][0].toUpperCase() + p[0].slice(1), ...p.slice(1)] : p);

/** What the investors have committed: in Hong Kong dollars like the net proceeds beside it. When only US dollars are given in total, the amounts of the table add up. */
function committed(D: Raw["deal"], b: Book): Fig {
  const T = D.total as NonNullable<Raw["deal"]["total"]> & C, xs = D.investors as (Raw["deal"]["investors"][number] & C)[], hk = xs.map((x) => num(x.hkd_million));
  if (T.currency === "HKD" || hk.some((v) => v === null) || xs.some((x) => x.c === undefined)) return b.said(T.amount, T.c);
  return { t: money(hk.reduce((n: number, v) => n + v!, 0), "HKD", b.lang), at: xs.map((x) => ({ c: x.c! })), how: xs.length > 1 ? xs.map((x) => x.hkd_million).join(" + ") : undefined };
}

/** The investors' shares of the offer added up. */
export function offerShare(D: Raw["deal"] | undefined): Fig | null {
  const v = D?.investors.map((x) => num(x.pct_offer)) ?? [];
  if (!v.length || v.some((x) => x === null)) return null;
  const n = v.reduce((a: number, x) => a + x!, 0);
  return { t: `${n.toFixed(1)}%`, at: D!.investors.map((x: any) => ({ c: x.c, k: x.shares ? 1 : 0 })), how: v.length > 1 ? D!.investors.map((x) => x.pct_offer).join(" + ") : undefined };
}

function results(b: Book): Seg[] {
  const { y, h, zh } = b, w = b.w, out: Seg[] = [];
  if (!b.S || y < 0) return out;
  const dir = (up: boolean) => (zh ? (up ? w.up : w.down) : up ? "rose" : "fell");
  const g = b.rate("pl", "revenue", y), Y = b.period(y);
  if (g) out.push(...(zh ? [`${Y}收入${dir(g.up)} `, g.fig, `，|`] : [`Revenue ${dir(g.up)} `, g.fig, ` in ${Y}. `]));
  else if (zh) out.push(`${Y}`);
  const v = b.val("pl", "profit", y), was = b.val("pl", "profit", prior(b.S, y)), p = b.amount("pl", "profit", y, true), pr = b.rate("pl", "profit", y);
  if (p && v !== null) {
    const old = was === null ? null : b.amount("pl", "profit", prior(b.S, y), true);
    if (v >= 0) {
      if (was !== null && was < 0) out.push(...(zh ? [`扭亏为盈，|净利润 `, p] : [`It turned a profit of `, p]));
      else if (pr) out.push(...(zh ? [`净利润${dir(pr.up)} `, pr.fig, `\u00a0¦至 `, p] : [`Net profit ${dir(pr.up)} `, pr.fig, ` to `, p]));
      else if (old) out.push(...(zh ? [`净利润由 `, old, `\u00a0¦${v > was! ? "增" : "降"}至 `, p] : [`Net profit went from `, old, ` to `, p]));
      else out.push(...(zh ? [`净利润 `, p] : [`Net profit was `, p]));
    } else if (was !== null && was > 0) out.push(...(zh ? [`由盈转亏，|亏损 `, p] : [`It fell to a loss of `, p]));
    else if (pr) out.push(...(zh ? [`亏损${pr.up ? w.widened : w.narrowed} `, pr.fig, `\u00a0¦至 `, p] : [`The loss ${pr.up ? "grew" : "shrank"} `, pr.fig, ` to `, p]));
    else out.push(...(zh ? [`亏损 `, p] : [`The loss was `, p]));
    out.push(zh ? `。|` : `. `);
  }
  const hv = b.val("pl", "profit", h), hp = b.amount("pl", "profit", h, true), hr = b.rate("pl", "profit", h);
  if (hp && hv !== null) {
    const H = b.period(h), loss = hv < 0;
    out.push(...(zh ? [`${H}${b.S.periods[h].months < 12 ? "¦" : ""}${loss ? "亏损" : "净利润"} `, hp] : [`In ${H} the ${loss ? "loss" : "profit"} was `, hp]));
    if (hr) out.push(...(zh ? [`，|同比${loss ? (hr.up ? w.widened : w.narrowed) : dir(hr.up)} `, hr.fig] : [`, ${hr.up ? "up" : "down"} `, hr.fig]));
    out.push(zh ? `。` : `.`);
  }
  return out;
}

/** The company's own adjusted profit. It can move the other way from the reported one, so it stands right under the headline. */
export function adjusted(b: Book): Seg[] {
  const S = b.S, a = S?.adjusted as (NonNullable<NonNullable<typeof S>["adjusted"]> & C) | null | undefined, zh = b.zh, w = b.w;
  if (!S || !a || a.c === undefined) return [];
  const at = (i: number) => { const k = i < 0 ? -1 : a.periods.indexOf(S.periods[i].key), v = num(a.values[k]); return v === null ? null : { v, k, ref: { c: a.c!, k } }; };
  const part = (i: number): Seg[] => {
    const x = at(i), y = i < 0 ? null : at(prior(S, i));
    if (!x) return [];
    const loss = x.v < 0, own: Fig = { t: money(Math.abs(x.v) * b.mul, S.currency, b.lang), at: [x.ref] }, P = b.period(i), p = y && y.v < 0 === loss && y.v ? (x.v / y.v - 1) * 100 : null;
    const rate: Fig | null = p === null || Math.abs(p) > 300 ? null : { t: `${Math.abs(p).toFixed(1)}%`, eq: `${signed(p)}%`, at: [x.ref, y!.ref], how: `${a.values[x.k]} ÷ ${a.values[y!.k]} − 1` };
    if (zh) return [`${P}${loss ? "亏损" : "利润"} `, own, ...(rate ? [`，${loss ? (p! > 0 ? w.widened : w.narrowed) : p! > 0 ? w.up : w.down} `, rate] : [])];
    return [`${loss ? "Loss" : "Profit"} of `, own, ` in ${P}`, ...(rate ? [`, ${p! > 0 ? "up" : "down"} `, rate] : [])];
  };
  const parts = [part(b.y), part(b.h)].filter((x) => x.length);
  return parts.flatMap((x, i): Seg[] => (i ? [zh ? "；" : ". ", ...x] : x));
}

const period = (b: Book, key: string) => b.labels(key).long;
const has = (f: Flag, i: number, b: Book) => { const p = i < 0 ? undefined : f.points.find((x) => x.period === b.S?.periods[i]?.key); return p && p.value !== null ? p : undefined; };
/** The point a check turns on: the latest year when it is bad by itself, else the latest period. */
function turn(f: Flag, b: Book): Point | undefined {
  const P = f.points.filter((p) => p.value !== null), Y = has(f, b.y, b), H = has(f, b.h, b);
  if (f.key === "loss" || f.key === "cash") return Y && Y.value! < 0 ? Y : P.at(-1);
  // gains first: they can make a profit look better than it is
  if (f.key === "oneoff") return [Y, H].filter((x) => !!x).sort((x, y) => Number(y!.value! > 0) - Number(x!.value! > 0) || Math.abs(y!.value!) - Math.abs(x!.value!))[0];
  if (f.key === "receivables") return Y && Y.value! >= LIMITS.receivables.watch ? Y : P.at(-1);
  if (f.key === "inventories") return stock(f, b)?.to;
  return P.at(-1);
}
/** Turnover of inventories in days: the rise of the latest year if it is over the limit, else the larger of the two rises the check looks at. */
function stock(f: Flag, b: Book): { from: Point; to: Point } | null {
  const pair = (i: number, j: number) => { const to = has(f, i, b), from = has(f, j, b); return to && from && from.value ? [{ from, to, up: to.value! / from.value }] : []; };
  const [year] = pair(b.y, b.S ? prior(b.S, b.y) : -1), [part] = pair(b.h, b.y);
  return year && (!part || year.up >= part.up || year.up >= 1 + LIMITS.inventories.watch / 100) ? year : part ?? null;
}
const days = (p: Point, b: Book): Fig => ({ t: daysText(p.value!, b.lang), at: p.refs });
const share1 = (p: Point): Fig => ({ t: `${Math.abs(p.value!).toFixed(1)}%`, at: p.refs });
/** How far current liabilities exceed current assets at the latest date. */
export function short(b: Book): Seg[] {
  const g = gap(b);
  return !g ? [] : b.zh ? [`${endOf(b, last(b)).replace("¦", "")}流动负债超过流动资产 `, g] : [`Current liabilities exceed current assets by `, g, ` at ${endOf(b, last(b))}`];
}
function gap(b: Book): Fig | null {
  const S = b.S; if (!S) return null;
  const i = S.dates.length - 1, a = line(S, "bs", "current_assets")[i], l = line(S, "bs", "current_liabilities")[i];
  return a === null || l === null || l <= a ? null : { t: money((l - a) * b.mul, S.currency, b.lang), at: [...refs(S, "bs", "current_liabilities", i), ...refs(S, "bs", "current_assets", i)], how: `(${printed(S, "bs", "current_liabilities", i)} − ${printed(S, "bs", "current_assets", i)}) ${S.unit}` };
}
const lossYear = (b: Book, key: string) => { const i = b.S?.periods.findIndex((p) => p.key === key) ?? -1; return (b.val("pl", "profit_before_tax", i) ?? b.val("pl", "profit", i) ?? 0) < 0; };

type Clause = { when: string; at: "in" | "at"; say: Seg[] };
/** "2026 年 6 月末" / "the end of June 2026". */
const endOf = (b: Book, key: string) => {
  const i = b.S?.dates.findIndex((d) => d.key === key) ?? -1; if (i < 0) return "";
  const [y, m] = b.S!.dates[i].end.split("-").map(Number);
  return b.zh ? `${b.date(i)}¦` : `the end of ${m === 12 ? "" : `${day(b.S!.dates[i].end, "en").split(" ")[1]} `}${y}`;
};
const last = (b: Book) => b.S?.dates.at(-1)?.key ?? "";
/** Which class of the Listing Rules the connected transactions reach. */
const reach = (b: Book) => { const x = (b.A.raw.risks?.related.items ?? []).map((i) => i.exempt ?? null); return x.includes("none") ? "none" : x.length && x.every((e) => e === "partial" || e === "full") ? "partial" : null; };
/** One clause for a check, and the time it speaks of. A part year may stand on a line of its own. */
export function flagSays(f: Flag, b: Book): Clause {
  const zh = b.zh, p = turn(f, b), cur = b.S?.currency ?? "RMB", In = (key: string) => { const t = period(b, key); return zh && !key.startsWith("FY") ? `${t}¦` : t; };
  const amt = (sign = false): Fig => ({ t: money(p!.value! * b.mul, cur, b.lang, sign), at: p!.refs });
  const c = (when: string, say: Seg[], at: Clause["at"] = "in"): Clause => ({ when, at, say });
  if (f.key === "loss" && p) return c(In(p.period), zh ? [`亏损 `, amt()] : [`a loss of `, amt()]);
  if (f.key === "cash" && p) return c(In(p.period), zh ? [`经营现金净流出 `, amt()] : [`an operating cash outflow of `, amt()]);
  if (f.key === "equity" && p) return c(endOf(b, p.period), zh ? [`净资产为 `, amt(true)] : [`liabilities above assets by `, amt()], "at");
  if (f.key === "debt") {
    const g = gap(b);
    if (f.level === "high" && p) return c(endOf(b, p.period), zh ? [`现金只够还 `, { t: `${Math.round(p.value! * 100)}%`, at: p.refs }, ` 的短期借款`] : [`cash for only `, { t: `${Math.round(p.value! * 100)}%`, at: p.refs }, ` of short-term loans`], "at");
    if (g) return c(endOf(b, last(b)), zh ? [`流动负债¦超过流动资产 `, g] : [`current liabilities above current assets by `, g], "at");
  }
  if (f.key === "margin") {
    const i = worst(b), d = b.points("gross_margin", i);
    const fell: Fig | null = d && { ...d, t: d.t.replace("−", ""), eq: d.t };
    if (fell) return c(In(b.S!.periods[i].key), zh ? [`毛利率降 `, fell] : [`gross margin down `, fell]);
  }
  if (f.key === "oneoff" && p) {
    const loss = lossYear(b, p.period), up = p.value! > 0;
    return c(In(p.period), zh ? [`税前${loss ? "亏损" : "利润"}的 `, share1(p), ` ¦${up ? "来自一次性收益" : loss ? "是一次性或非现金项目" : "被一次性损失抵掉"}`] : [share1(p), ` of the pre-tax ${loss ? "loss" : "profit"} ${up ? "from one-off gains" : loss ? "from one-off or non-cash items" : "lost to one-off items"}`]);
  }
  if (f.key === "receivables" && p) return c(In(p.period), zh ? [`应收周转 `, days(p, b)] : [`receivables outstanding for `, days(p, b)]);
  const st = f.key === "inventories" ? stock(f, b) : null;
  if (st) return c(In(st.to.period), zh ? [`存货周转放慢至 `, days(st.to, b)] : [`inventory turnover slowing to `, days(st.to, b)]);
  if (f.key === "customers" && p) return c(In(p.period), zh ? [`前五大客户¦占收入 `, share1(p)] : [share1(p), ` of revenue from five customers`]);
  if (f.key === "suppliers" && p) return c(In(p.period), zh ? [`前五大供应商¦占采购 `, share1(p)] : [share1(p), ` of purchases from five suppliers`]);
  const k = reach(b);
  return c("", [zh ? `有${k === "none" ? "非豁免" : k ? "部分豁免的" : "持续"}关连交易` : `${k === "none" ? "connected transactions that are not exempt" : "connected transactions that continue"}`]);
}
/** The period in which gross margin fell most against the year before. */
export function worst(b: Book): number {
  const g = b.ratio("gross_margin")?.points ?? [];
  const drop = (i: number) => { const j = b.S && i >= 0 ? prior(b.S, i) : -1; const x = g[i]?.value, y = g[j]?.value; return x == null || y == null ? -Infinity : y - x; };
  return drop(b.h) > drop(b.y) ? b.h : b.y;
}
const first = (s: string) => s && s[0].toUpperCase() + s.slice(1);
/** Title and one line for a check in the overview. */
export function flagCard(f: Flag, b: Book): { title: string; why: Seg[] } {
  const zh = b.zh, p = turn(f, b), cur = b.S?.currency ?? "RMB", P = p ? period(b, p.period) : "";
  const amt = (sign = false): Fig => ({ t: money(p!.value! * b.mul, cur, b.lang, sign), at: p!.refs }), of = (zhText: string, fig: Fig, en: string): Seg[] => (zh ? [`${P}${zhText} `, fig] : [fig, ` ${en} in ${P}`]);
  const yearBad = p?.period.startsWith("FY");
  switch (f.key) {
    case "loss": return { title: zh ? "还在亏损" : "Loss-making", why: p ? of("亏损", amt(), "loss") : [] };
    case "cash": return { title: zh ? (yearBad ? "经营现金流为负" : "经营现金流转负") : yearBad ? "Operating cash outflow" : "Operating cash turned negative", why: p ? of("净流出", amt(), "outflow") : [] };
    case "equity": return { title: zh ? "负债超过资产" : "Liabilities exceed assets", why: p ? (zh ? [`${endOf(b, p.period)}净资产 `, amt(true)] : [`by `, amt(), ` at ${endOf(b, p.period)}`]) : [] };
    case "debt": {
      const g = gap(b);
      if (f.level === "high" && p) return { title: zh ? "现金不够还短债" : "Cash short of loans due", why: zh ? [`${endOf(b, p.period)}只够还短期借款的 `, { t: `${Math.round(p.value! * 100)}%`, at: p.refs }] : [`Covers `, { t: `${Math.round(p.value! * 100)}%`, at: p.refs }, ` at ${endOf(b, p.period)}`] };
      return { title: zh ? "短期偿债偏紧" : "Tight in the short term", why: g ? (zh ? [`${endOf(b, last(b))}流动负债超过流动资产 `, g] : [`Current liabilities exceed current assets by `, g]) : [] };
    }
    case "margin": {
      const i = worst(b), r = b.ratio("gross_margin"), j = b.S ? prior(b.S, i) : -1, x = b.ratioFig(r, j), y = b.ratioFig(r, i);
      return { title: zh ? "毛利率下滑" : "Gross margin fell", why: x && y ? [`${b.short(j)} `, x, ` → ${b.short(i)} `, y] : [] };
    }
    case "oneoff": {
      const loss = p && lossYear(b, p.period), up = p && p.value! > 0;
      return { title: zh ? (up ? "利润含一次性收益" : "一次性项目影响大") : up ? "One-off gains in the profit" : "Large one-off items", why: p ? of(`占税前${loss ? "亏损" : "利润"}`, share1(p), `of the pre-tax ${loss ? "loss" : "profit"}`) : [] };
    }
    case "receivables": return { title: zh ? "回款慢" : "Slow to collect", why: p ? of("应收周转", days(p, b), "to collect") : [] };
    case "inventories": { const s = stock(f, b); return { title: zh ? "存货周转变慢" : "Slower inventories", why: s ? (zh ? [`周转由 `, days(s.from, b), ` 增至 `, days(s.to, b)] : [`From `, days(s.from, b), ` to `, days(s.to, b), ` in ${period(b, s.to.period)}`]) : [] }; }
    case "customers": return { title: zh ? "客户集中" : "Few customers", why: p ? of("前五大占收入", share1(p), "of revenue from five") : [] };
    case "suppliers": return { title: zh ? "供应商集中" : "Few suppliers", why: p ? of("前五大占采购", share1(p), "of purchases from five") : [] };
    case "related": {
      const k = reach(b), it = (b.A.raw.risks?.related.items ?? []) as C[], at = it.flatMap((x) => (x.c === undefined ? [] : [{ c: x.c }]));
      const on: Seg = at.length ? { t: zh ? "上市后继续" : "Continue after listing", at } : zh ? "上市后继续" : "Continue after listing";
      return { title: zh ? (k === "none" ? "有非豁免关连交易" : "有持续关连交易") : "Connected transactions", why: [on, k === "none" ? (zh ? "，须独立股东批准或获豁免" : ", and need independent shareholders or a waiver") : k ? (zh ? "，须申报和公告" : ", with reporting duties") : ""] };
    }
  }
}

/** "全球市场" is "全球"; "新兴市场" stays. */
export const place = (s: string) => s.replace(/^(全球|中国|中国内地|国内|亚洲|美国|欧洲)市场$/, "$1");
const where = (place: string) => (!place ? "" : /^global$/i.test(place) ? "worldwide" : `in ${place}`);
type Ranking = Raw["market"]["ranking"][number];
type Ranked = Ranking["rows"][number] & C;
/** What is ranked and where, in the reader's language. */
export const market = (r: Ranking, lang: Lang) => ({ product: loc(r.product, lang), place: place(loc(r.region, lang)) });
/** What a rank stands on: the printed share, else the amount or count in the table. */
export function score(r: Ranking, x: Ranked, b: Book): Fig | null {
  const t = x.share ?? (x.value ? (r.unit && /RMB|HK\$|US\$|HKD|USD/i.test(r.unit) ? amountText(`${r.unit.match(/RMB|HK\$|US\$|HKD|USD/i)![0]}${x.value} ${/billion|bn/i.test(r.unit) ? "billion" : /million|mn/i.test(r.unit) ? "million" : ""}`.trim(), b.lang) : x.value) : null);
  return t && x.c !== undefined ? { t, at: [{ c: x.c, k: 0 }] } : null;
}
/** The number behind a rank, for the length of its bar. */
export const weight = (x: Ranked) => num(x.share) ?? inMillion(x.value) ?? 0;
/** Own position in the first market with the nearest rival, and the position in the next market that adds something. */
function rivals(M: Raw["market"] | undefined, b: Book): Seg[] {
  const zh = b.zh, own = (M?.ranking ?? []).flatMap((r) => { const me = r.rows.find((x) => x.self) as Ranked | undefined; return me ? [{ r, me }] : []; });
  if (!own.length) return [];
  const cut = (s: string) => { const m = s.match(/^(.*?)\s*[（(](.*)[)）]$/); return m ? [m[1], m[2]] : [s, ""]; };
  // "among specialised makers only" holds for both ranks: it is said once, at the end
  const terms = own.slice(0, 2).map((x) => cut(loc(x.r.measure, b.lang))[1]), both = terms.length > 1 && terms[0] === terms[1] ? terms[0] : "";
  const part = (x: (typeof own)[number], prev?: (typeof own)[number]): Seg[] => {
    const [m, all] = cut(loc(x.r.measure, b.lang)), q = both ? "" : all, t = market(x.r, b.lang), p = prev && market(prev.r, b.lang);
    const same = p?.product === t.product && p.place === t.place, sameProduct = prev && !same && p?.product === t.product && loc(prev.r.measure, b.lang) === loc(x.r.measure, b.lang);
    // "~23.7%" in the table reads "about 23.7%" in a sentence
    const told = (f: Fig | null) => f && { ...f, t: f.t.replace(/^[~∼～≈]\s*/, b.w.approx) };
    const sh = told(score(x.r, x.me, b)), pct = !!x.me.share, lead = x.me.rank === "1";
    const next = prev ? undefined : (x.r.rows as Ranked[]).filter((o) => !o.self).sort((a, c) => Number(a.rank) - Number(c.rank))[0], theirs = next ? told(score(x.r, next, b)) : null;
    if (zh) {
      const head = same ? `按${m}` : sameProduct ? t.place : `${t.place}${t.product}¦按${m}`;
      return [`${head}第${count(Number(x.me.rank) || 0, "zh")}`, ...(q && !sameProduct ? [`¦（${q}）`] : []), ...(sh ? [`，|${pct ? "份额 " : ""}`, sh] : []), ...(theirs ? [`，|${lead ? "其后" : "第一"}是 ${next!.name} `, theirs] : [])];
    }
    const head = same ? `No.\u00a0${x.me.rank} by ${lower(m)}` : sameProduct ? `No.\u00a0${x.me.rank} ${where(t.place)}` : `${t.product} ${where(t.place)}: No.\u00a0${x.me.rank} by ${lower(m)}`;
    return [`${head}${q && !sameProduct ? ` (${q})` : ""}`, ...(sh ? [` with `, sh] : []), ...(theirs ? [`, ${lead ? "ahead of" : "behind"} ${next!.name} at `, theirs] : [])];
  };
  const out = part(own[0]);
  if (own[1]) out.push(zh ? `；|` : `; `, ...part(own[1], own[0]));
  if (both) out.push(zh ? `|（均${both}）` : ` (both: ${both})`);
  return [...out, zh ? `。` : `.`];
}

export type Term = { key: string; label: string; fig: Fig; note?: Seg[]; full?: string };
/** Offer terms for the overview, in a fixed order. */
export function offer(b: Book, now = new Date()): Term[] {
  const O = (b.A.raw.profile?.offer ?? []) as any[], out: Term[] = [], zh = b.zh, today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const net = b.A.raw.deal?.net as (NonNullable<Raw["deal"]["net"]> & C) | null | undefined, home = (b.A.raw.profile?.status ?? []).find((x) => /\bA Shares?\b/.test(x.q) && /closing price/i.test(x.q)) as C | undefined;
  const of = (key: string) => O.find((x) => x.key === key), yet = (iso: string | null | undefined): iso is string => !!iso && iso >= today;
  for (const key of ["price", "market_cap", "shares", "net_proceeds", "sponsor", "listing_date"]) {
    const o = of(key); if (!o) continue;
    let t: string = o.value, label = b.w.offer[key], note: Seg[] | undefined, full: string | undefined;
    if (key === "price") {
      const n = [...t.matchAll(/([\d,]+\.\d+|[\d,]+)/g)].map((m) => m[1]).filter((x) => /\d/.test(x)), hk = /HK/.test(t);
      if (n.length && n.length <= 2) t = zh ? `${n.join("–")} ${hk ? "港元" : ""}`.trim() : `${hk ? "HK$" : ""}${n.join("–")}`;
    }
    if (key === "shares") {
      const h = of("hk_shares"), a = num(h?.value), all = num(t);
      if (a && all && a < all) note = [`${b.w.hkPart} `, { t: `${((a / all) * 100).toFixed(1)}%`, at: [{ c: h.c }, { c: o.c }], how: `${h.value} ÷ ${o.value}` }];
      if (zh) t = `${t} 股`;
    }
    if (key === "net_proceeds" || key === "market_cap") t = b.amountText(t);
    // what the figure rests on: the middle of a price range, or the market price of the shares already traded at home
    if (key === "net_proceeds" && net?.c !== undefined && /mid-?point/i.test(`${net.q} ${net.en ?? ""}`)) note = [{ t: b.w.midPrice, at: [{ c: net.c }] }];
    if (key === "market_cap" && /\bH Shares?\b/.test(o.q)) label = b.w.offer.h_cap;
    if (key === "market_cap" && home?.c !== undefined) note = [{ t: b.w.aShares, at: [{ c: home.c }] }];
    if (key === "sponsor") { full = t; t = t.split(/;\s*/).map((s) => s.replace(/,? (?:Company )?(?:Limited|Ltd\.?|L\.?L\.?C\.?)$/i, "")).join(zh ? "；" : "; "); }
    if (key === "listing_date") {
      const iso = isoOf(t), end = isoOf(of("apply_until")?.value ?? "");
      if (iso) { t = day(iso, b.lang); if (yet(iso)) label = b.w.offer.soon; }
      if (yet(end)) note = [{ t: b.w.closes(zh ? `${Number(end.slice(5, 7))} 月 ${Number(end.slice(8))} 日` : day(end, "en").replace(/ \d{4}$/, "")), at: [{ c: of("apply_until").c }] }];
    }
    out.push({ key, label, fig: { t, at: [{ c: o.c }] }, note, full });
  }
  return out;
}

/** The one-off items of the latest year, or of the latest period when the year has none. */
export function oneoffs(b: Book) {
  const S = b.S, xs = (S?.special ?? []) as (NonNullable<NonNullable<typeof S>["special"]>[number] & { said: C })[];
  const on = (i: number) => (i < 0 ? [] : xs.filter((x) => x.periods.includes(S!.periods[i].key))), y = S ? on(latestYear(S)) : [];
  return y.length ? y : S ? on(latestPart(S)) : [];
}
/** Change of a figure of a check against the period it is compared with, for the table of checks. Days of a part year stand against the last full year, so the line says which. */
export function moved(f: Flag, b: Book, i: number): string | null {
  if (f.key === "margin") return b.points("gross_margin", i)?.t.replaceAll(" ", "\u00a0") ?? null;
  if (f.key !== "inventories" || !b.S) return null;
  const a = has(f, i, b), j = i === b.h ? b.y : prior(b.S, i), c = has(f, j, b);
  return a && c?.value ? b.w.against(b.short(j), `${signed((a.value! / c.value - 1) * 100, 0)}%`) : null;
}
