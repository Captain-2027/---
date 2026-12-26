import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Flag, Point } from "../core/metrics.ts";
import { dateOf, LIMITS } from "../core/metrics.ts";
import type { Loc, Split, Share } from "../core/schema.ts";
import { num } from "../core/num.ts";
import { match, type Investor } from "../core/entity.ts";
import { zhName } from "../core/names.ts";
import { simplified } from "../core/simplified.ts";
import { air, type Fig } from "./book.ts";
import type { Doc } from "./doc.ts";
import type { View } from "./i18n.ts";
import { cell, loc, money, shortKey, upper } from "./format.ts";
import { flagCard, offer, place, say, share, top } from "./say.ts";
import { Answer, Cited, F, keyOf, Mark, Said, T, useUi } from "./ui.tsx";
import { tell, useWords } from "./confirm.ts";
import { get } from "./files.ts";

type C = { c?: number };
const H = ({ children, side }: { children: ReactNode; side?: ReactNode }) => <div className="h"><h2>{children}</h2>{side}</div>;

/* ── what is it ── */
export function Company({ doc }: { doc: Doc }) {
  const u = useUi(), { b, w } = u, P = b.A.raw.profile, on = b.F.filter((f) => f.level === "high" || f.level === "watch"), terms = offer(b);
  const name = b.zh ? b.A.filing.name.zh || P?.name_en : b.A.filing.name.en || P?.name_en;
  return (
    <>
      <Answer s={say("company", b)} />
      {P?.what && <p className="what"><b>{name}</b> <Cited t={loc(P.what, u.lang)} c={(P.what as C).c} /></p>}
      {b.S && b.y >= 0 && <Key />}
      {(on.length > 0 || terms.length > 0) && (
        <div className="two">
          <div className="flags">
            {on.slice(0, 3).map((f) => { const x = flagCard(f, b); return <div className="flag" key={f.key}><a href={`#${doc.code}-watch`}>{x.title}<Mark kind="wave" /></a><p><T s={x.why} /></p></div>; })}
            {on.length > 3 && <a className="more" href={`#${doc.code}-watch`}>{w.more(on.length - 3)}</a>}
          </div>
          <dl className="offer">{terms.map((o) => <div key={o.label}><dt>{o.label}</dt><dd><F f={o.fig} /></dd></div>)}</dl>
        </div>
      )}
    </>
  );
}
function Key() {
  const { b, w } = useUi(), cols = [b.y, b.h].filter((i) => i >= 0), gm = b.ratio("gross_margin");
  const rows: { name: string; fig(i: number): Fig | null; change(i: number): Fig | null; bad(i: number): boolean }[] = [
    { name: w.rev, fig: (i) => b.amount("pl", "revenue", i), change: (i) => b.change("pl", "revenue", i), bad: () => false },
    { name: w.gm, fig: (i) => b.ratioFig(gm, i), change: (i) => b.points("gross_margin", i), bad: () => false },
    { name: w.np, fig: (i) => b.amount("pl", "profit", i), change: (i) => b.change("pl", "profit", i), bad: (i) => (b.val("pl", "profit", i) ?? 0) < 0 },
    { name: w.ocf, fig: (i) => b.amount("cf", "operating", i), change: (i) => b.change("cf", "operating", i), bad: (i) => (b.val("cf", "operating", i) ?? 0) < 0 },
  ];
  return (
    <table className={`key n${cols.length}`}>
      <thead><tr><th />{cols.map((i) => <th scope="col" key={i}>{i === b.y ? w.year(b.short(i)) : b.short(i)}{!b.S!.periods[i].audited && <small>{w.unaudited}</small>}</th>)}</tr></thead>
      <tbody>
        {rows.filter((r) => cols.some((i) => r.fig(i))).map((r) => (
          <tr key={r.name}><th scope="row">{r.name}</th>
            {cols.map((i) => { const f = r.fig(i), d = r.change(i); return <td key={i}><span className="v">{f && r.bad(i) ? <span className="ringed"><F f={f} /><Mark kind="ring" /></span> : <F f={f} />}</span><span className="d">{d && <F f={d} />}</span></td>; })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/* ── how does it earn ── */
export function Earns() {
  const u = useUi(), { b, w } = u, R = b.A.raw.revenue, P = b.A.raw.profile;
  const about = (n: Loc) => P?.products.find((p) => loc(p.name, u.lang) === loc(n, u.lang));
  return (
    <>
      <Answer s={say("earns", b)} />
      {P?.model && <Said x={P.model as Loc & C} className="lead" />}
      {R?.by_product && <Mix title={w.products} s={R.by_product} periods={R.periods} about={about} />}
      {R?.by_region && <Mix title={w.regions} s={R.by_region} periods={R.periods} />}
      {R && (R.customers.top5.length > 0 || R.suppliers.top5.length > 0) && (
        <>
          {R.customers.top5.length > 0 && <Trade title={w.customers} of={w.ofRevenue} x={R.customers} periods={R.periods} />}
          {R.suppliers.top5.length > 0 && <Trade title={w.suppliers} of={w.ofPurchases} x={R.suppliers} periods={R.periods} />}
        </>
      )}
    </>
  );
}
/** A period above a column: the year, and under it the part of the year. */
function When({ k }: { k: string }) {
  const t = shortKey(k, useUi().lang), m = t.match(/^(\d{4}) (.+)$/) ?? t.match(/^(.+) (\d{4})$/);
  return m ? <>{/^\d{4}$/.test(m[1]) ? m[1] : m[2]}<small>{/^\d{4}$/.test(m[1]) ? m[2] : m[1]}</small></> : <>{t}</>;
}
function Mix({ title, s, periods, about }: { title: string; s: Split; periods: string[]; about?: (n: Loc) => { what: Loc } | undefined }) {
  const u = useUi(), y = top(s, periods)?.i ?? periods.length - 1;
  return (
    <div className="scroll"><table className="grid mix">
      <thead><tr><th scope="col" className="ttl">{title}</th>{periods.map((p, i) => <th scope="col" key={p} className={i === y ? "on" : ""}><When k={p} /></th>)}</tr></thead>
      <tbody>{s.rows.map((r, n) => {
        const a = about?.(r.name), v = num(share(s, r, y)?.t);
        return <tr key={n} className={r.sub ? "sub" : ""}>
          <th scope="row"><span>{air(loc(r.name, u.lang))}</span>{a && <small>{air(loc(a.what, u.lang))}</small>}{!r.sub && v !== null && v > 0 && <i style={{ width: `${v}%` }} />}</th>
          {periods.map((p, i) => <td key={p} className={i === y ? "on" : ""}><F f={share(s, r, i)} /></td>)}
        </tr>;
      })}</tbody>
    </table></div>
  );
}
function Trade({ title, of, x, periods }: { title: string; of: string; x: { top1: Share[]; top5: Share[]; who: (Loc & C) | null }; periods: string[] }) {
  const { w } = useUi();
  const at = (s: Share[], p: string): Fig | null => { const r = s.find((q) => q.period === p) as (Share & C) | undefined, v = num(r?.pct); return v === null || !r ? null : { t: `${v.toFixed(1)}%`, at: r.c === undefined ? [] : [{ c: r.c }] }; };
  // the same columns as the breakdowns above, so that a year reads straight down
  const cols = periods;
  return (
    <div className="trade">
      <div className="scroll"><table className="grid mix">
        <thead><tr><th scope="col" className="ttl">{title}<small>{of}</small></th>{cols.map((p) => <th scope="col" key={p}><When k={p} /></th>)}</tr></thead>
        <tbody>{([[w.top5, x.top5], [w.top1, x.top1]] as const).filter(([, s]) => s.length).map(([n, s]) => <tr key={n}><th scope="row">{n}</th>{cols.map((p) => <td key={p}><F f={at(s, p)} /></td>)}</tr>)}</tbody>
      </table></div>
      <Said x={x.who} />
    </div>
  );
}

/* ── how well ── */
type Tab = "pl" | "bs" | "cf" | "ratios";
export function Results() {
  const u = useUi(), { b, w } = u, S = b.S, [tab, setTab] = useState<Tab>("pl");
  if (!S) return null;
  const F0 = S as typeof S & { special?: { period: string; said: Loc & C }[] }, recent = b.A.raw.risks?.recent ?? [];
  return (
    <>
      <Answer s={say("results", b)} />
      <Chart />
      <div className="tabs" role="tablist">{(["pl", "bs", "cf", "ratios"] as Tab[]).map((t) => <button type="button" role="tab" key={t} id={`tab-${t}`} aria-controls="statement" aria-selected={t === tab} onClick={() => setTab(t)}>{w.tabs[t]}</button>)}</div>
      <div className="scroll" role="tabpanel" id="statement" aria-labelledby={`tab-${tab}`}><Statement tab={tab} /></div>
      <p className="unit">{tab === "ratios" ? w.own : w.unit(w.unitOf[S.currency] ?? S.currency)}</p>
      {!!F0.special?.length && <><H>{w.special}</H>{F0.special.map((x, i) => <Said key={i} x={x.said} />)}</>}
      {recent.length > 0 && <><H>{w.recent}</H>{recent.map((x, i) => <Said key={i} x={x as Loc & C} />)}</>}
    </>
  );
}
const STRONG = new Set(["revenue", "gross_profit", "operating_profit", "profit", "total_assets", "total_liabilities", "total_equity", "operating"]);
function Statement({ tab }: { tab: Tab }) {
  const { b, w } = useUi(), S = b.S!;
  if (tab === "bs") return (
    <table className="grid pl"><thead><tr><th />{S.dates.map((d, i) => <th scope="col" key={d.key}>{b.date(i)}</th>)}</tr></thead>
      <tbody>{S.bs.map((r) => <tr key={r.key} className={STRONG.has(r.key) ? "s" : ""}><th scope="row">{w.bs[r.key]}</th>{S.dates.map((d, i) => <td key={d.key}><F f={b.cell("bs", r.key, i)} /></td>)}</tr>)}</tbody></table>
  );
  const head = <thead><tr><th />{S.periods.map((p) => <th scope="col" key={p.key}><When k={p.key} />{!p.audited && <small>{w.unaudited}</small>}</th>)}</tr></thead>;
  if (tab === "ratios") return (
    <table className="grid pl">{head}<tbody>{b.R.map((r) => <tr key={r.key}><th scope="row">{w.ratio[r.key]}</th>
      {S.periods.map((p, i) => { const f = b.ratioFig(r, i); return <td key={p.key}><F f={f} />{f?.how && <sup>*</sup>}</td>; })}</tr>)}</tbody></table>
  );
  const adj = tab === "pl" ? (S.adjusted as (NonNullable<typeof S.adjusted> & C) | null | undefined) : null;
  return (
    <table className="grid pl">{head}<tbody>
      {S[tab].map((r) => <tr key={r.key} className={STRONG.has(r.key) ? "s" : ""}><th scope="row">{w[tab][r.key]}</th>{S.periods.map((p, i) => <td key={p.key}><F f={b.cell(tab, r.key, i)} /></td>)}</tr>)}
      {adj && <tr><th scope="row">{w.adjusted}</th>{S.periods.map((p) => { const k = adj.periods.indexOf(p.key), v = num(adj.values[k]); return <td key={p.key}><F f={v === null || adj.c === undefined ? null : { t: cell(v * b.mul), at: [{ c: adj.c, k }] }} /></td>; })}</tr>}
    </tbody></table>
  );
}

function useWidth<E extends HTMLElement>() {
  const ref = useRef<E>(null), [w, setW] = useState(0);
  useLayoutEffect(() => { const e = ref.current!; setW(e.clientWidth); const ro = new ResizeObserver(() => setW(e.clientWidth)); ro.observe(e); return () => ro.disconnect(); }, []);
  return [ref, w] as const;
}
/** Gross margin above, revenue with the profit inside it below, a loss hanging under the axis. Columns stand over those of the table. */
function Chart() {
  const { b, w, lang } = useUi(), S = b.S!, [ref, W] = useWidth<HTMLElement>(), n = S.periods.length;
  const rev = S.periods.map((_, i) => b.val("pl", "revenue", i)), np = S.periods.map((_, i) => b.val("pl", "profit", i));
  const small = W < 520, name = W * (lang === "zh" ? 0.19 : 0.24), col = (W - name) / n, bar = small ? 34 : 46, X = (i: number) => name + col * (i + 1) - bar / 2;
  const up = Math.max(0, ...rev.map((v) => v ?? 0)), down = Math.max(0, ...np.map((v) => -(v ?? 0))), tall = 132, px = (v: number) => (v / (up + down || 1)) * tall;
  // one unit for the whole chart, named once beside it
  const M = Math.max(up, down) * b.mul, big = lang === "zh" ? M >= 100 : M >= 1000, d = big && M / (lang === "zh" ? 100 : 1000) < 100 ? 2 : 1;
  const unit = money(big ? (lang === "zh" ? 100 : 1000) : 1, S.currency, lang).replace(/[\d.,]+/, "").trim();
  const said = (part: "pl", key: string, i: number): Fig | null => {
    const f = b.amount(part, key, i), v = b.val(part, key, i);
    return f && v !== null ? { ...f, t: `${v < 0 ? "−" : ""}${Math.abs((v * b.mul) / (lang === "zh" ? (big ? 100 : 0.01) : big ? 1000 : 1)).toLocaleString("en-US", { minimumFractionDigits: big ? d : 0, maximumFractionDigits: big ? d : 0 })}` } : null;
  };
  const gm = b.ratio("gross_margin"), g = gm?.points.map((p) => p.value) ?? [], has = g.some((v) => v !== null);
  const lo = Math.min(...g.filter((v): v is number => v !== null)), hi = Math.max(...g.filter((v): v is number => v !== null)), Y = (v: number) => 58 - ((v - lo) / (hi - lo || 1)) * 24;
  // a line joins full years, another the part years: the two are not comparable
  const runs = [S.periods.flatMap((p, i) => (p.months === 12 ? [i] : [])), S.periods.flatMap((p, i) => (p.months !== 12 ? [i] : []))].map((r) => r.filter((i) => g[i] != null));
  return (
    <figure className={`ch${small ? " small" : ""}`} ref={ref} aria-label={`${w.gm}, ${w.rev}, ${w.np}`} role="group">
      {W > 0 && has && (
        <div className="line">
          <svg aria-hidden="true" width={W} height="78">{runs.map((r, k) => r.length > 1 && <polyline key={k} points={r.map((i) => `${X(i)},${Y(g[i]!)}`).join(" ")} />)}{g.map((v, i) => v !== null && <circle key={i} cx={X(i)} cy={Y(v)} r="4" />)}</svg>
          <span className="n" style={{ top: 34 }}>{w.gm}</span>
          {g.map((v, i) => v !== null && <span className="pt" key={i} style={{ left: X(i), top: Y(v) - 31 }}><F f={b.ratioFig(gm, i)} /></span>)}
        </div>
      )}
      {W > 0 && (
        <div className="bars" style={{ height: tall + 28 + (down ? 26 : 24) }}>
          <span className="n"><span><i className="rev" />{w.rev}</span>{np.some((v) => (v ?? 0) > 0) && <span><i className="np" />{w.np}</span>}{down > 0 && <span><i className="ls" />{w.loss}</span>}<small>{unit}</small></span>
          <div className="axis" style={{ top: 28 + px(up) }} />
          {S.periods.map((p, i) => {
            const r = rev[i] ?? 0, v = np[i] ?? 0, x = X(i) - bar / 2, base = 28 + px(up);
            return <div key={p.key}>
              <i className="rev" style={{ left: x, top: base - px(r), width: bar, height: px(r) }} />
              {v > 0 && <i className="np" style={{ left: x, top: base - Math.max(px(v), 2), width: bar, height: Math.max(px(v), 2) }} />}
              {v < 0 && <i className="ls" style={{ left: x, top: base, width: bar, height: px(-v) }} />}
              <span className="pt" style={{ left: X(i), top: base - px(r) - 26 }}><F f={said("pl", "revenue", i)} /></span>
              <span className={`pt${v < 0 ? " bad" : ""}`} style={{ left: X(i), top: base + (v < 0 ? px(-v) : 0) + 2 }}><F f={said("pl", "profit", i)} /></span>
            </div>;
          })}
        </div>
      )}
    </figure>
  );
}

/* ── what to watch ── */
export function Watch() {
  const u = useUi(), { b, w } = u, K = b.A.raw.risks;
  const chapter = b.A.filing.chapters.some((c) => c.key === "connected");
  return (
    <>
      <Answer s={say("watch", b)} />
      <Checks />
      {K && K.top.length > 0 && <><H>{w.risks}</H><ol className="risks">{K.top.map((r, i) => <li key={i}><h3>{air(loc(r.title, u.lang))}</h3><p><Cited t={loc(r.why, u.lang)} c={(r as C).c} /></p></li>)}</ol></>}
      {K && <><H>{w.related}</H>{K.related.items.length ? K.related.items.map((x, i) => <Said key={i} x={x as Loc & C} />) : <p className="said">{chapter ? w.noRelated : w.noChapter}</p>}</>}
    </>
  );
}
function Checks() {
  const { b, w } = useUi(), [rules, setRules] = useState(false), S = b.S, cur = S?.currency ?? "RMB";
  const key = (i: number) => (i >= 0 ? S?.periods[i]?.key : undefined), Y = key(b.y), P = key(b.h);
  const at = (f: Flag, i: number): Fig | null => {
    let p: Point | undefined;
    if (f.key === "equity") p = S && i >= 0 ? f.points[dateOf(S, i)] : undefined;
    else p = f.points.find((x) => x.period === key(i));
    if (!p || p.value === null) return null;
    const t = f.unit === "money" ? money(p.value * b.mul, cur, b.lang, true) : f.unit === "days" ? `${Math.round(p.value)}${b.zh ? " 天" : " days"}` : `${p.value.toFixed(1)}%`;
    return { t, at: p.refs };
  };
  const rule = (f: Flag) => {
    const r = w.rule, L = LIMITS;
    return f.key === "margin" ? r.margin(L.margin.watch, L.margin.high) : f.key === "receivables" ? r.receivables(L.receivables.watch, L.receivables.high) : f.key === "customers" ? r.customers(L.customers.watch, L.customers.high, L.customers.single) : r[f.key];
  };
  const related = b.A.raw.risks?.related.items as C[] | undefined;
  return (
    <table className="grid checks">
      <thead><tr><th scope="col" className="ttl">{w.checks}<button type="button" className="txt" aria-pressed={rules} onClick={() => setRules(!rules)}>{rules ? w.hideRules : w.rules}</button></th>{Y && <th scope="col">{b.short(b.y)}</th>}{P && <th scope="col">{b.short(b.h)}</th>}<th scope="col">{w.judged}</th></tr></thead>
      <tbody>{b.F.map((f) => {
        const cols = [Y ? b.y : -1, P ? b.h : -1].filter((i) => i >= 0);
        return <tr key={f.key} className={f.level}>
          <th scope="row"><span>{w.flag[f.key]}</span>{rules && <small>{rule(f)}</small>}</th>
          {f.key === "related" ? <td colSpan={cols.length}>{related?.length ? <F f={{ t: b.zh ? `${related.length} 项` : String(related.length), at: related.map((x) => ({ c: x.c! })) }} /> : <span className="nil">–</span>}</td>
            : cols.map((i) => <td key={i}><F f={at(f, i)} /></td>)}
          <td className="lv"><span>{w.level[f.level]}{f.level === "high" && <Mark kind="wave" />}</span></td>
        </tr>;
      })}</tbody>
    </table>
  );
}

/* ── against whom ── */
export function Rivals() {
  const u = useUi(), { b, w } = u, M = b.A.raw.market, P = b.A.raw.profile, [i, setI] = useState(0);
  if (!M) return null;
  const s = say("rivals", b), R = M.ranking[i];
  const cut = (x: string) => x.match(/^(.*?)\s*[（(](.*)[)）]$/)?.slice(1) ?? [x, ""];
  const label = (r: typeof R) => { const [p, g] = loc(r.title, u.lang).split(/[，,]\s*/); return [upper(place(g ?? "") || p), cut(loc(r.measure, u.lang))[0]]; };
  const products = new Set(M.ranking.map((r) => loc(r.title, u.lang).split(/[，,]\s*/)[0]));
  const widest = R ? Math.max(...R.rows.map((r) => num(r.share) ?? 0)) : 0;
  return (
    <>
      {s.length ? <Answer s={s} /> : <h1 className="ans">{w.noRivals}</h1>}
      {R && (
        <>
          {M.ranking.length > 1 && <div className="tabs" role="tablist">{M.ranking.map((r, k) => { const [a, m] = label(r); return <button type="button" role="tab" key={k} aria-selected={k === i} aria-controls="ranking" onClick={() => setI(k)}>{air(products.size > 1 && u.lang === "zh" ? `${a}${loc(r.title, u.lang).split("，")[0]}` : a)}<small>{m}</small></button>; })}</div>}
          <ol className="rank" id="ranking" role="tabpanel" aria-label={loc(R.title, u.lang)}>
            {R.rows.map((r, k) => (
              <li key={k} className={r.self ? "me" : ""}>
                <span className="no">{r.rank}</span>
                <span className="who">{r.self ? (b.zh ? b.A.filing.short.zh : b.A.filing.short.en) || w.self : r.name}{r.who && <small>{air(loc(r.who, u.lang))}</small>}</span>
                <span className="v"><F f={r.share ? { t: r.share, at: [{ c: (r as C).c!, k: 0 }] } : null} /></span>
                <i style={{ width: widest ? `${((num(r.share) ?? 0) / widest) * 100}%` : 0 }} />
              </li>
            ))}
          </ol>
          <p className="unit">{[loc(R.title, u.lang), loc(R.measure, u.lang), b.zh ? `${R.year} 年` : R.year].filter(Boolean).map(air).join(b.zh ? " · " : ", ")}{R.rows.some((r) => !r.self && /^Company [A-Z]/.test(r.name)) && <span>{w.others}</span>}</p>
        </>
      )}
      {M.size && <><H>{w.size}</H><Said x={M.size as Loc & C} /></>}
      {P && P.edge.length > 0 && <><H>{w.edge}</H>{P.edge.map((x, k) => <Said key={k} x={x as Loc & C} />)}</>}
      {M.rivals.length > 0 && <ul className="plain">{M.rivals.map((r, k) => <li key={k}><p className="said"><b>{r.name}</b> <Cited t={loc(r.what, u.lang)} c={(r as C).c} /></p></li>)}</ul>}
    </>
  );
}

/* ── whose money, for what ── */
export type Index = { filings: number; investors: Investor[]; names: Record<string, { zh?: string; en: string; url: string; sample?: boolean }> };
let index: Promise<Index> | null = null;
export const investorIndex = () => { index ??= get<Index>("investors.json"); index.catch(() => { index = null; }); return index; };

export function Money({ doc }: { doc: Doc }) {
  const u = useUi(), { b, w } = u, D = b.A.raw.deal;
  if (!D) return null;
  const s = say("money", b);
  return (
    <>
      {s.length > 0 && <Answer s={s} />}
      {D.uses.length > 0 && (
        <><H>{w.uses}</H><ul className="bar">{D.uses.map((x, i) => { const c = (x as C).c!; return (
          <li key={i}><span>{air(loc(x.what, u.lang))}</span><span className="d">{x.amount && b.amountText(x.amount)}</span><span className="r"><F f={x.pct ? { t: x.pct, at: [{ c }] } : null} /></span><i style={{ width: `${num(x.pct) ?? 0}%` }} /></li>); })}</ul></>
      )}
      {D.investors.length ? <Investors doc={doc} /> : <><H>{w.investors}</H><p className="said">{w.noInvestors}</p></>}
      {D.holders.length > 0 && (
        <><table className="grid hold"><thead><tr><th scope="col" className="ttl">{w.holders}</th><th scope="col">{w.before}</th><th scope="col">{w.after}</th></tr></thead>
          <tbody>{D.holders.map((x, i) => { const c = (x as C).c!; return <tr key={i}><th scope="row">{x.name}<small>{air(loc(x.role, u.lang))}</small></th><td><F f={x.before ? { t: x.before, at: [{ c }] } : null} /></td><td>{x.after ?? <span className="nil">–</span>}</td></tr>; })}</tbody></table>
          <Said x={D.control as (Loc & C) | null} /></>
      )}
    </>
  );
}

function Investors({ doc }: { doc: Doc }) {
  const u = useUi(), { b, w } = u, D = b.A.raw.deal!, words = useWords();
  const [ix, setIx] = useState<Index | null>(null), [all, setAll] = useState(false), [open, setOpen] = useState<number | null>(null), [names, setNames] = useState<{ en: string; zh: string; p: number }[]>([]);
  useEffect(() => { let on = true; investorIndex().then((x) => on && setIx(x), () => {}); return () => { on = false; }; }, []);
  useEffect(() => { let on = true; if (!doc.sample) doc.text().then((t) => on && setNames(t.names)); return () => { on = false; }; }, [doc]);
  let fresh = ix ? ix.investors.length : 0;
  const list = D.investors.map((x) => {
    const zh = zhName(names, x.name), m = ix ? match(x.name, x.group, ix.investors, zh && simplified(zh)) : null, same = m?.same ?? null;
    const key = same ? `${same.id}_${doc.code}` : "", word = key ? words[key] : undefined;
    const id = word?.v === "no" ? word.id! : same?.id ?? (ix ? `INV-${String(++fresh).padStart(4, "0")}` : "");
    const others = same && word?.v !== "no" ? same.seen.filter((s) => s.code !== b.A.filing.code) : [];
    return { x: x as typeof x & C & { wc?: number | null }, m, same, key, word, id, others };
  });
  // the first investor that also appears elsewhere is open on arrival: it shows what the IDs are for
  const first = list.findIndex((x) => x.others.length > 0), shown = open ?? (first >= 0 && first < 8 ? first : -1), rows = all ? list : list.slice(0, 8);
  const name = (code: string) => { const n = ix!.names[code]; return (b.zh && n?.zh) || n?.en || code; };
  return (
    <>
      <div className="h ih"><h2>{w.investors}</h2><small>{w.amount}</small><small>{w.ofOffer}</small></div>
      <ul className="inv">
        {rows.map(({ x, m, same, key, word, id, others }, i) => {
          const at = [{ c: x.c! }], k = keyOf(at), on = u.sel?.key === k, isOpen = i === shown;
          return (
            <li key={x.short + i}>
              <button type="button" className="row" aria-pressed={on} aria-expanded={isOpen} onClick={() => { u.pick({ key: k, at }); setOpen(isOpen && on ? -2 : i); }}>
                <span className="nm"><b>{x.short}</b>{others.length > 0 && <small>{w.alsoN(new Set(others.map((s) => s.code)).size)}</small>}</span>
                <span className="id">{id}{others.length > 0 && <i aria-hidden="true">{w.alsoN(new Set(others.map((s) => s.code)).size)}</i>}</span><span className="r">{b.amountText(x.amount)}</span><span className="r">{x.pct_offer ?? "–"}</span>
                {on && <Mark kind="row" id={k} go={u.fresh} />}
              </button>
              {isOpen && (
                <div className="inside">
                  <p className="full"><b>{x.name}</b>{same?.zh && b.zh && <span>{same.zh}</span>}<br /><Cited t={loc(x.who, u.lang)} c={x.wc} /></p>
                  {same && word?.v !== "no" && others.length > 0 && (
                    <div className="also"><p>{w.alsoIn}</p><ul>{others.map((s, n) => { const f = ix!.names[s.code]; return <li key={n}><a href={f?.sample ? `#${s.code}-money` : `${f?.url}#page=${s.p}`} {...(f?.sample ? {} : { target: "_blank", rel: "noreferrer" })}>{name(s.code)}</a><span>{s.code}</span><span>{b.amountText(s.amount)}</span><span>{s.pct}</span></li>; })}</ul></div>
                  )}
                  {same && (others.length > 0 || word) && (
                    <div className="yn">{word ? <><span role="status">{word.v === "yes" ? w.confirmed : `${w.split} ${word.id}`}</span><button type="button" className="txt" onClick={() => tell(key, null, ix!.investors)}>{w.undo}</button></>
                      : <><button type="button" onClick={() => tell(key, "yes", ix!.investors)}>{w.same}</button><button type="button" onClick={() => tell(key, "no", ix!.investors)}>{w.notSame}</button></>}</div>
                  )}
                  {ix && !others.length && !word && <p className="full">{w.only}</p>}
                  {!!m?.maybe.length && <p className="full">{w.maybe}{b.zh ? "：" : ": "}{m.maybe.slice(0, 3).map((e) => `${e.zh && b.zh ? e.zh : e.name} ${e.id}`).join(b.zh ? "；" : "; ")}</p>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {list.length > 8 && <button type="button" className="more" onClick={() => setAll(!all)}>{all ? w.less : w.allOf(list.length)}</button>}
      <p className="unit">{D.basis && <span>{air(loc(D.basis, u.lang))}</span>}{ix && <span>{w.indexed(ix.filings)}</span>}</p>
    </>
  );
}

export const SECTION: Record<View, (p: { doc: Doc }) => ReactNode> = { company: Company, earns: Earns, results: Results, watch: Watch, rivals: Rivals, money: Money };
