import type { Raw, Split } from "../core/schema.ts";
import type { Flag } from "../core/metrics.ts";
import { prior } from "../core/metrics.ts";
import { num } from "../core/num.ts";
import type { Book, Fig, Seg } from "./book.ts";
import type { View } from "./i18n.ts";
import { loc, money, isoOf, day, count, periodOf } from "./format.ts";

/**
 * The sentence at the top of each view. Written by code from proven figures, so it cannot say anything the filing does not.
 * "|" marks where a Chinese line may break.
 */
const lower = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
const an = (s: string) => (/^[aeiou]/i.test(s) ? "An" : "A");
type C = { c?: number };

/** The largest line of a breakdown in the latest full year. */
export function top(s: Split | null | undefined, periods: string[]): { i: number; row: Split["rows"][number]; fig: Fig } | null {
  if (!s) return null;
  const i = periods.reduce((b, p, n) => (p.startsWith("FY") ? n : b), -1);
  const rows = s.rows.filter((r) => !r.sub && num(r.pct[i]) !== null).sort((a, b) => num(b.pct[i])! - num(a.pct[i])!);
  return rows[0] ? { i, row: rows[0], fig: share(rows[0], i)! } : null;
}
export const share = (r: { pct: (string | null)[] } & C, i: number): Fig | null => {
  const v = num(r.pct[i]);
  return v === null ? null : { t: `${v.toFixed(1)}%`, at: r.c === undefined ? [] : [{ c: r.c, k: i, pct: true }] };
};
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
    if (rev && t) out.push(...(zh ? [`，|`, t.fig, ` 来自${L(t.row.name)}`] : [`, `, t.fig, ` of it from ${lower(L(t.row.name))}`]));
    if (rev) out.push(zh ? `。` : `.`);
    if (!out.length && r.profile?.what) out.push(L(r.profile.what));
    return out;
  }
  if (view === "earns") {
    const R = r.revenue; if (!R) return [];
    const p = top(R.by_product, R.periods), g = top(R.by_region, R.periods), i = (p ?? g)?.i, key = i === undefined ? R.customers.top5.at(-1)?.period : R.periods[i];
    const c = pctFig(R.customers.top5.find((x) => x.period === key) as any), Y = key ? periodOf(key, b.lang) : "";
    const out: Seg[] = [];
    if (p) out.push(...(zh ? [`${Y} `, p.fig, ` 的收入|来自${L(p.row.name)}`] : [`In ${Y}, `, p.fig, ` of revenue came from ${lower(L(p.row.name))}`]));
    if (g) out.push(...(zh ? [p ? `，|` : `${Y} `, g.fig, p ? ` 来自${L(g.row.name)}` : ` 的收入|来自${L(g.row.name)}`] : [p ? ` and ` : `In ${Y}, `, g.fig, p ? ` from ${L(g.row.name)}` : ` of revenue came from ${L(g.row.name)}`]));
    if (p || g) out.push(zh ? `。|` : `. `);
    if (c) out.push(...(zh ? [`${p || g ? "" : Y}前五大客户占 `, c, `。`] : [`The five largest customers brought `, c, p || g ? `.` : ` in ${Y}.`]));
    return out;
  }
  if (view === "results") return results(b);
  if (view === "watch") {
    const on = b.F.filter((f) => f.level === "high" || f.level === "watch").slice(0, 3);
    if (!on.length) return [zh ? "七项检查|都没有异常。" : "None of the checks raised a flag."];
    const parts = on.map((f) => flagSays(f, b));
    return parts.flatMap((p, i) => [...(i ? [zh ? `；|` : `; `] : []), ...(i || zh ? p : cap(p))]).concat(zh ? "。" : ".");
  }
  if (view === "rivals") return rivals(r.market, b);
  const D = r.deal, out: Seg[] = [];
  const net = r.profile?.offer.find((o) => o.key === "net_proceeds") as any, use = [...(D?.uses ?? [])].filter((u) => num(u.pct) !== null).sort((x, y) => num(y.pct)! - num(x.pct)!)[0] as any;
  if (net) out.push(...(zh ? [`净募资 `, b.said(net.value, net.c)] : [`It raises `, b.said(net.value, net.c), ` net`]));
  if (use) out.push(...(zh ? [out.length ? `，|` : ``, { t: use.pct, at: [{ c: use.c }] }, ` 用于${L(use.what)}`] : [out.length ? `, ` : ``, { t: use.pct, at: [{ c: use.c }] }, ` for ${lower(L(use.what))}`]));
  if (out.length) out.push(zh ? `。|` : `. `);
  const T = D?.total as any, sum = offerShare(D);
  if (D?.investors.length && T) {
    out.push(...(zh ? [`基石投资者认购 `, b.said(T.amount, T.c)] : [`Cornerstone investors take `, b.said(T.amount, T.c)]));
    if (sum) out.push(...(zh ? [`，|占发售股份 `, sum] : [`, or `, sum, ` of the offer`]));
    out.push(zh ? `。` : `.`);
  }
  return out;
}
const cap = (p: Seg[]): Seg[] => (typeof p[0] === "string" ? [p[0][0].toUpperCase() + p[0].slice(1), ...p.slice(1)] : p);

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
      else if (pr) out.push(...(zh ? [`净利润${dir(pr.up)} `, pr.fig, `|至 `, p] : [`Net profit ${dir(pr.up)} `, pr.fig, ` to `, p]));
      else if (old) out.push(...(zh ? [`净利润由 `, old, `|${v > was! ? "增" : "降"}至 `, p] : [`Net profit went from `, old, ` to `, p]));
      else out.push(...(zh ? [`净利润 `, p] : [`Net profit was `, p]));
    } else if (was !== null && was > 0) out.push(...(zh ? [`由盈转亏，|亏损 `, p] : [`It fell to a loss of `, p]));
    else if (pr) out.push(...(zh ? [`亏损${pr.up ? w.widened : w.narrowed} `, pr.fig, `|至 `, p] : [`The loss ${pr.up ? "grew" : "shrank"} `, pr.fig, ` to `, p]));
    else out.push(...(zh ? [`亏损 `, p] : [`The loss was `, p]));
    out.push(zh ? `。|` : `. `);
  }
  const hv = b.val("pl", "profit", h), hp = b.amount("pl", "profit", h, true), hr = b.rate("pl", "profit", h);
  if (hp && hv !== null) {
    const H = b.period(h), loss = hv < 0;
    out.push(...(zh ? [`${H}${loss ? "亏损" : "净利润"} `, hp] : [`In ${H} the ${loss ? "loss" : "profit"} was `, hp]));
    if (hr) out.push(...(zh ? [`，|同比${loss ? (hr.up ? w.widened : w.narrowed) : dir(hr.up)} `, hr.fig] : [`, ${loss ? (hr.up ? "up" : "down") : hr.up ? "up" : "down"} `, hr.fig]));
    out.push(zh ? `。` : `.`);
  }
  return out;
}

const period = (b: Book, key: string) => { const i = b.S?.periods.findIndex((p) => p.key === key) ?? -1; return i < 0 ? "" : b.period(i); };
/** The point a check turns on: the latest year when it is bad by itself, else the latest period. */
function turn(f: Flag, b: Book) {
  const P = f.points.filter((p) => p.value !== null);
  if (f.key === "loss" || f.key === "cash") { const y = P.find((p) => p.period === b.S?.periods[b.y]?.key); return y && y.value! < 0 ? y : P.at(-1); }
  return P.at(-1);
}
/** One clause for a check, as it stands in the sentence of the view. */
export function flagSays(f: Flag, b: Book): Seg[] {
  const zh = b.zh, p = turn(f, b), cur = b.S?.currency ?? "RMB";
  const amt = (): Fig => ({ t: money(Math.abs(p!.value!) * b.mul, cur, b.lang), at: p!.refs });
  if (f.key === "loss" && p) return zh ? [`${period(b, p.period)}亏损 `, amt()] : [`a loss of `, amt(), ` in ${period(b, p.period)}`];
  if (f.key === "cash" && p) return zh ? [`${period(b, p.period)}|经营现金净流出 `, amt()] : [`operating cash outflow of `, amt(), ` in ${period(b, p.period)}`];
  if (f.key === "equity" && p) return zh ? [`净负债 `, amt()] : [`net liabilities of `, amt()];
  if (f.key === "margin") { const i = worst(b), d = b.points("gross_margin", i); return d ? (zh ? [`${b.period(i)}|毛利率降 `, { ...d, t: d.t.replace("−", "") }] : [`gross margin down `, { ...d, t: d.t.replace("−", "") }, ` in ${b.period(i)}`]) : []; }
  if (f.key === "receivables" && p) return zh ? [`应收周转 `, { t: `${Math.round(p.value!)} 天`, at: p.refs }] : [`receivables take `, { t: `${Math.round(p.value!)} days`, at: p.refs }];
  if (f.key === "customers" && p) return zh ? [`前五大客户|占收入 `, { t: `${p.value!.toFixed(1)}%`, at: p.refs }] : [`the five largest customers bring `, { t: `${p.value!.toFixed(1)}%`, at: p.refs }, ` of revenue`];
  return [zh ? `有持续关连交易` : `connected transactions continue`];
}
/** The period in which gross margin fell most against the year before. */
export function worst(b: Book): number {
  const g = b.ratio("gross_margin")?.points ?? [];
  const drop = (i: number) => { const j = b.S && i >= 0 ? prior(b.S, i) : -1; const x = g[i]?.value, y = g[j]?.value; return x == null || y == null ? -Infinity : y - x; };
  return drop(b.h) > drop(b.y) ? b.h : b.y;
}
const first = (s: string) => s && s[0].toUpperCase() + s.slice(1);
/** Title, one line and the place to look for a check in the overview. */
export function flagCard(f: Flag, b: Book): { title: string; why: Seg[] } {
  const zh = b.zh, p = turn(f, b), cur = b.S?.currency ?? "RMB";
  const amt = (): Fig => ({ t: money(Math.abs(p!.value!) * b.mul, cur, b.lang), at: p!.refs });
  const yearBad = p?.period.startsWith("FY");
  switch (f.key) {
    case "loss": return { title: zh ? "还在亏损" : "Loss-making", why: p ? [`${first(period(b, p.period))}${zh ? "亏损 " : ": "}`, amt()] : [] };
    case "cash": return { title: zh ? (yearBad ? "经营现金流为负" : "经营现金流转负") : yearBad ? "Operating cash outflow" : "Operating cash turned negative", why: p ? [`${first(period(b, p.period))}${zh ? "净流出 " : ": "}`, amt()] : [] };
    case "equity": return { title: zh ? "净负债" : "Net liabilities", why: p ? [zh ? "负债超过资产 " : "Liabilities exceed assets by ", amt()] : [] };
    case "margin": {
      const i = worst(b), r = b.ratio("gross_margin"), j = b.S ? prior(b.S, i) : -1, x = b.ratioFig(r, j), y = b.ratioFig(r, i);
      return { title: zh ? "毛利率下滑" : "Gross margin fell", why: x && y ? [`${b.short(j)} `, x, ` → ${b.short(i)} `, y] : [] };
    }
    case "receivables": return { title: zh ? "回款慢" : "Slow to collect", why: p ? [zh ? `${period(b, p.period)}应收周转 ` : `${first(period(b, p.period))}: `, { t: zh ? `${Math.round(p.value!)} 天` : `${Math.round(p.value!)} days`, at: p.refs }] : [] };
    case "customers": return { title: zh ? "客户集中" : "Few customers", why: p ? [zh ? "前五大占收入 " : "Five largest bring ", { t: `${p.value!.toFixed(1)}%`, at: p.refs }] : [] };
    case "related": {
      const it = b.A.raw.risks?.related.items as any[] | undefined;
      return { title: zh ? "有持续关连交易" : "Connected transactions", why: it?.length ? (zh ? ["上市后继续 ", { t: `${it.length} 项`, at: it.map((x) => ({ c: x.c })) }] : [{ t: `${it.length}`, at: it.map((x) => ({ c: x.c })) }, " continue after listing"]) : [zh ? "上市后继续" : "Continue after listing"] };
    }
  }
}

const where = (place: string) => (!place ? "" : /^global$/i.test(place) ? "worldwide" : `in ${place}`);
/** Own position in the first market, and in the next one that adds something. */
function rivals(M: Raw["market"] | undefined, b: Book): Seg[] {
  const zh = b.zh, own = (M?.ranking ?? []).flatMap((r) => { const me = r.rows.find((x) => x.self) as any; return me ? [{ r, me }] : []; });
  if (!own.length) return [];
  const cut = (s: string) => { const m = s.match(/^(.*?)\s*[（(](.*)[)）]$/); return m ? [m[1], m[2]] : [s, ""]; };
  const market = (t: string) => { const [p, g] = t.split(/[，,]\s*/); return { product: p, place: g ?? "" }; };
  const part = (x: (typeof own)[number], prev?: (typeof own)[number]): Seg[] => {
    const T = loc(x.r.title, b.lang), [m, q] = cut(loc(x.r.measure, b.lang)), t = market(T);
    const same = prev && loc(prev.r.title, b.lang) === T, sameProduct = prev && !same && market(loc(prev.r.title, b.lang)).product === t.product && loc(prev.r.measure, b.lang) === loc(x.r.measure, b.lang);
    const sh = x.me.share ? [{ t: x.me.share, at: [{ c: x.me.c, k: 0 }] } as Fig] : [];
    if (zh) {
      const head = same ? `按${m}` : sameProduct ? t.place : `${t.place}${t.product}|按${m}`;
      return [`${head}第${count(Number(x.me.rank) || 0, "zh")}`, ...(q && !sameProduct ? [`（${q}）`] : []), ...(sh.length ? [`，|份额 `, ...sh] : [])];
    }
    const head = same ? `No. ${x.me.rank} by ${lower(m)}` : sameProduct ? `No. ${x.me.rank} ${where(t.place)}` : `${t.product} ${where(t.place)}: No. ${x.me.rank} by ${lower(m)}`;
    return [`${head}${q && !sameProduct ? ` (${q})` : ""}`, ...(sh.length ? [` with `, ...sh] : [])];
  };
  const out = part(own[0]);
  if (own[1]) out.push(zh ? `；|` : `; `, ...part(own[1], own[0]));
  return [...out, zh ? `。` : `.`];
}

/** Offer terms for the overview, in a fixed order. */
export function offer(b: Book, now = new Date()): { label: string; fig: Fig }[] {
  const O = (b.A.raw.profile?.offer ?? []) as any[], out: { label: string; fig: Fig }[] = [], zh = b.zh;
  for (const key of ["price", "shares", "net_proceeds", "listing_date"]) {
    const o = O.find((x) => x.key === key); if (!o) continue;
    let t: string = o.value, label = b.w.offer[key];
    if (key === "price") {
      const n = [...t.matchAll(/([\d,]+\.\d+|[\d,]+)/g)].map((m) => m[1]).filter((x) => /\d/.test(x)), hk = /HK/.test(t);
      if (n.length && n.length <= 2) t = zh ? `${n.join("–")} ${hk ? "港元" : ""}`.trim() : `${hk ? "HK$" : ""}${n.join("–")}`;
    }
    if (key === "shares") t = zh ? `${t} 股` : t;
    if (key === "net_proceeds") t = b.amountText(t);
    if (key === "listing_date") {
      const iso = isoOf(t);
      if (iso) { t = day(iso, b.lang); if (iso > `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`) label = b.w.offer.soon; }
    }
    out.push({ label, fig: { t, at: [{ c: o.c }] } });
  }
  return out;
}
