import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Flag, Point } from "../core/metrics.ts";
import { dateOf, LIMITS } from "../core/metrics.ts";
import type { Exempt, Loc, Split, Share } from "../core/schema.ts";
import { inMillion, num } from "../core/num.ts";
import { match, type Investor } from "../core/entity.ts";
import { shortZh } from "../core/names.ts";
import { air, type Fig } from "./book.ts";
import type { Doc } from "./doc.ts";
import type { View } from "./i18n.ts";
import { cell, daysText, loc, money, together, upper } from "./format.ts";
import { adjusted, flagCard, market, moved, offer, oneoffs, say, score, share, short, top, weight } from "./say.ts";
import { Answer, Cited, F, keyOf, Mark, Odd, proof, Said, T, Tx, useUi } from "./ui.tsx";
import { tell, useWords } from "./confirm.ts";
import { get } from "./files.ts";

type C = { c?: number; c2?: number; c3?: number };
const H = ({ children, side }: { children: ReactNode; side?: ReactNode }) => <div className="h"><h2>{children}</h2>{side}</div>;
const raised = (f: Flag) => f.level === "high" || f.level === "watch";

/* ── what is it ── */
export function Company({ doc }: { doc: Doc }) {
  const u = useUi(), { b, w } = u, P = b.A.raw.profile, told = P?.status ?? [], on = b.F.filter(raised), terms = offer(b);
  const name = b.zh ? b.A.filing.name.zh || P?.name_en : b.A.filing.name.en || P?.name_en;
  const waiting = !b.S && (doc.state.statements === "wait" || doc.state.statements === "run");
  return (
    <>
      <Answer s={say("company", b)} />
      {P?.what && <p className="what"><b>{air(name ?? "")}</b> <Cited t={loc(P.what, u.lang)} at={proof(P.what as C)} /></p>}
      {told.length > 0 && <dl className="notes facts">{told.map((x, i) => <div key={i}><dt>{i ? "" : w.listing}</dt><dd><Cited t={loc(x, u.lang)} at={proof(x as C)} /></dd></div>)}</dl>}
      {terms.length > 0 && <dl className="offer">{terms.map((o) => <div key={o.key} className={`o-${o.key}`}><dt>{o.label}</dt><dd title={o.full}><F f={o.fig} />{o.note && <small><T s={o.note} /></small>}</dd></div>)}</dl>}
      {(waiting || (b.S && b.y >= 0)) && <Key waiting={waiting} />}
      {on.length > 0 && (
        <div className={`flags n${Math.min(on.length, 3)}`}>
          {on.slice(0, 3).map((f) => { const x = flagCard(f, b); return <div className="flag" key={f.key}><a href={`#${doc.code}-watch`}>{x.title}<Mark kind="wave" /></a><p><T s={x.why} /></p></div>; })}
          {on.length > 3 && <a className="more" href={`#${doc.code}-watch`}>{w.more(on.length - 3)}</a>}
        </div>
      )}
    </>
  );
}
/** The four figures that say most, for the latest year and the latest period. A profit with large one-off items in it carries a star. */
function Key({ waiting }: { waiting: boolean }) {
  const { b, w, lang } = useUi(), cols = [b.y, b.h].filter((i) => i >= 0), gm = b.ratio("gross_margin");
  const once = b.F.some((f) => f.key === "oneoff" && raised(f)) ? (oneoffs(b)[0]?.said as (Loc & C) | undefined) : undefined;
  const line = (part: "pl" | "cf", key: string) => ({ fig: (i: number) => b.amount(part, key, i, false, cols), change: (i: number) => b.change(part, key, i), bad: (i: number) => (b.val(part, key, i) ?? 0) < 0 });
  const rows: { name: string; star?: boolean; fig(i: number): Fig | null; change(i: number): Fig | null; bad(i: number): boolean }[] = [
    { name: w.rev, ...line("pl", "revenue") },
    { name: w.gm, fig: (i) => b.ratioFig(gm, i), change: (i) => b.points("gross_margin", i), bad: () => false },
    { name: w.np, star: !!once, ...line("pl", "profit") },
    { name: w.ocf, ...line("cf", "operating") },
  ];
  if (waiting) return <table className="key n1" aria-busy="true"><tbody>{rows.map((r) => <tr key={r.name}><th scope="row">{r.name}</th><td><span className="v nil">…</span></td></tr>)}</tbody></table>;
  return (
    <>
      <table className={`key n${cols.length}`}>
        <thead><tr><th />{cols.map((i) => <th scope="col" key={i}>{i === b.y ? w.year(b.short(i)) : b.short(i)}{!b.S!.periods[i].audited && <small>{w.unaudited}</small>}</th>)}</tr></thead>
        <tbody>
          {rows.filter((r) => cols.some((i) => r.fig(i))).map((r) => (
            <tr key={r.name}><th scope="row">{r.name}{r.star && <sup>*</sup>}</th>
              {cols.map((i) => { const f = r.fig(i), d = r.change(i), bad = !!f && r.bad(i); return <td key={i}><span className="v">{bad && i === cols.at(-1) ? <span className="ringed"><F f={f} /><Mark kind="ring" /></span> : <F f={f} className={bad ? "bad" : ""} />}</span><span className="d">{d && <F f={d} />}</span></td>; })}
            </tr>
          ))}
        </tbody>
      </table>
      {once && <p className="foot"><sup>*</sup> <Cited t={loc(once, lang)} at={proof(once)} /></p>}
    </>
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
      {R && R.customers.top5.length > 0 && <Trade title={w.customers} of={w.ofRevenue} x={R.customers} periods={R.periods} />}
      {R && R.suppliers.top5.length > 0 && <Trade title={w.suppliers} of={w.ofPurchases} x={R.suppliers} periods={R.periods} />}
    </>
  );
}
/** A period above a column: the year, and under it the part of the year. */
function When({ k, mark }: { k: string; mark?: ReactNode }) {
  const t = useUi().b.labels(k).short, m = t.match(/^(\d{4}) (.+)$/) ?? t.match(/^(.+) (\d{4})$/);
  return m ? <>{/^\d{4}$/.test(m[1]) ? m[1] : m[2]}<small>{/^\d{4}$/.test(m[1]) ? m[2] : m[1]}{mark}</small></> : <>{t}{mark}</>;
}
function Mix({ title, s, periods, about }: { title: string; s: Split; periods: string[]; about?: (n: Loc) => { what: Loc } | undefined }) {
  const u = useUi(), y = top(s, periods)?.i ?? periods.length - 1;
  return (
    <div className="scroll"><table className={`grid mix p${periods.length}`}>
      <thead><tr><th scope="col" className="ttl">{title}</th>{periods.map((p, i) => <th scope="col" key={p} className={i === y ? "on" : ""}><When k={p} /></th>)}</tr></thead>
      <tbody>{s.rows.map((r, n) => {
        const a = about?.(r.name), v = num(share(s, r, y)?.t);
        return <tr key={n} className={r.sub ? "sub" : ""}>
          <th scope="row"><span>{air(loc(r.name, u.lang))}</span>{a && <small><Tx t={loc(a.what, u.lang)} /></small>}{!r.sub && v !== null && v > 0 && <i style={{ width: `${v}%` }} />}</th>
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
  return (
    <div className="trade">
      <div className="scroll"><table className={`grid mix p${periods.length}`}>
        <thead><tr><th scope="col" className="ttl">{title}<small>{of}</small></th>{periods.map((p) => <th scope="col" key={p}><When k={p} /></th>)}</tr></thead>
        <tbody>{([[w.top5, x.top5], [w.top1, x.top1]] as const).filter(([, s]) => s.length).map(([n, s]) => <tr key={n}><th scope="row">{n}</th>{periods.map((p) => <td key={p}><F f={at(s, p)} /></td>)}</tr>)}</tbody>
      </table></div>
      <Said x={x.who} />
    </div>
  );
}

/* ── how well ── */
type Tab = "pl" | "bs" | "cf" | "ratios";
export function Results() {
  const u = useUi(), { b, w, lang } = u, S = b.S, [tab, setTab] = useState<Tab>("pl");
  if (!S) return null;
  const own = adjusted(b), once = S.special ?? [], news = b.A.raw.risks?.recent ?? [], gear = S.ratios.find((r) => r.key === "gearing" && r.how);
  const note = (label: string, x: ReactNode, k: string) => <div key={k}><dt>{label}</dt><dd>{x}</dd></div>, cited = (x: Loc) => <Cited t={loc(x, lang)} at={proof(x as C)} />;
  return (
    <>
      <Answer s={say("results", b)} />
      {(own.length > 0 || once.length > 0 || news.length > 0) && (
        <dl className="notes">
          {own.length > 0 && note(w.ownWay, <T s={own} />, "own")}
          {once.map((x, i) => note(i ? "" : w.once, cited(x.said), `once${i}`))}
          {news[0] && note(w.newest, cited(news[0]), "new")}
        </dl>
      )}
      <Chart />
      <div className="tabs" role="tablist">{(["pl", "bs", "cf", "ratios"] as Tab[]).map((t) => <button type="button" role="tab" key={t} id={`tab-${t}`} aria-controls="statement" aria-selected={t === tab} onClick={() => setTab(t)}>{w.tabs[t]}</button>)}</div>
      <div className="scroll" role="tabpanel" id="statement" aria-labelledby={`tab-${tab}`}><Statement tab={tab} /></div>
      <p className="unit">
        <span>{tab === "ratios" ? w.own : w.unit(w.unitOf[S.currency] ?? S.currency)}</span>
        {tab === "ratios" && gear && <span>{w.gearingHow}{b.zh ? "：" : ": "}<Tx t={loc(gear.how, lang)} /></span>}
        {tab !== "bs" && S.periods.some((p) => !p.audited) && <span>† {w.audit}</span>}
      </p>
      {news.length > 1 && <><H>{w.recent}</H>{news.slice(1).map((x, i) => <Said key={i} x={x as Loc & C} />)}</>}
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
  const head = <thead><tr><th />{S.periods.map((p) => <th scope="col" key={p.key}><When k={p.key} mark={!p.audited && <sup title={w.audit}>†</sup>} /></th>)}</tr></thead>;
  if (tab === "ratios") return (
    <table className="grid pl">{head}<tbody>{b.R.map((r) => <tr key={r.key}><th scope="row">{w.ratio[r.key]}</th>
      {S.periods.map((p, i) => { const f = b.ratioFig(r, i); return <td key={p.key}><F f={f} />{f?.how && <sup>*</sup>}</td>; })}</tr>)}</tbody></table>
  );
  const adj = tab === "pl" ? (S.adjusted as (NonNullable<typeof S.adjusted> & C) | null | undefined) : null;
  return (
    <table className="grid pl">{head}<tbody>
      {S[tab].map((r) => <tr key={r.key} className={STRONG.has(r.key) ? "s" : ""}><th scope="row">{w[tab][r.key]}</th>{S.periods.map((p, i) => <td key={p.key}><F f={b.cell(tab, r.key, i)} /></td>)}</tr>)}
      {adj && <tr><th scope="row">{w.adjusted}<small>{w.nonIfrs}</small></th>{S.periods.map((p) => { const k = adj.periods.indexOf(p.key), v = num(adj.values[k]); return <td key={p.key}><F f={v === null || adj.c === undefined ? null : { t: cell(v * b.mul, b.digits(tab)), eq: money(v * b.mul, S.currency, b.lang, true), at: [{ c: adj.c, k }] }} /></td>; })}</tr>}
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
  const up = Math.max(0, ...rev.map((v) => v ?? 0)), down = Math.max(0, ...np.map((v) => -(v ?? 0))), tall = 112, px = (v: number) => (v / (up + down || 1)) * tall;
  // one unit for the whole chart, named once beside it
  const M = Math.max(up, down) * b.mul, big = lang === "zh" ? M >= 100 : M >= 1000, d = big && M / (lang === "zh" ? 100 : 1000) < 100 ? 2 : 1;
  const unit = money(big ? (lang === "zh" ? 100 : 1000) : 1, S.currency, lang).replace(/[\d.,]+/, "").trim();
  const said = (part: "pl", key: string, i: number): Fig | null => {
    const f = b.amount(part, key, i), v = b.val(part, key, i);
    return f && v !== null ? { ...f, eq: f.t, t: `${v < 0 ? "−" : ""}${Math.abs((v * b.mul) / (lang === "zh" ? (big ? 100 : 0.01) : big ? 1000 : 1)).toLocaleString("en-US", { minimumFractionDigits: big ? d : 0, maximumFractionDigits: big ? d : 0 })}` } : null;
  };
  const gm = b.ratio("gross_margin"), g = gm?.points.map((p) => p.value) ?? [], has = g.some((v) => v !== null);
  const lo = Math.min(...g.filter((v): v is number => v !== null)), hi = Math.max(...g.filter((v): v is number => v !== null)), Y = (v: number) => 56 - ((v - lo) / (hi - lo || 1)) * 22;
  // a line joins full years, another the part years: the two are not comparable
  const runs = [S.periods.flatMap((p, i) => (p.months === 12 ? [i] : [])), S.periods.flatMap((p, i) => (p.months !== 12 ? [i] : []))].map((r) => r.filter((i) => g[i] != null));
  return (
    <figure className={`ch${small ? " small" : ""}`} ref={ref} aria-label={`${w.gm}, ${w.rev}, ${w.np}`} role="group">
      {W > 0 && <div className="per">{S.periods.map((p, i) => <span key={p.key} style={{ left: X(i) }}><When k={p.key} /></span>)}</div>}
      {W > 0 && has && (
        <div className="line">
          <svg aria-hidden="true" width={W} height="66">{runs.map((r, k) => r.length > 1 && <polyline key={k} points={r.map((i) => `${X(i)},${Y(g[i]!)}`).join(" ")} />)}{g.map((v, i) => v !== null && <circle key={i} cx={X(i)} cy={Y(v)} r="4" />)}</svg>
          <span className="n" style={{ top: 34 }}>{w.gm}</span>
          {g.map((v, i) => v !== null && <span className="pt" key={i} style={{ left: X(i), top: Y(v) - 31 }}><F f={b.ratioFig(gm, i)} /></span>)}
        </div>
      )}
      {W > 0 && (
        <div className="bars" style={{ height: tall + 28 + (down ? 26 : 24) }}>
          <span className="n"><span><i className="rev" />{w.rev}</span>{np.some((v) => (v ?? 0) > 0) && <span><i className="np" />{w.np}</span>}{down > 0 && <span><i className="ls" />{w.loss}</span>}<small>{unit}</small></span>
          <div className="axis" style={{ top: 28 + px(up), left: down ? name : 0 }} />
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
  const rank: Record<Exempt, number> = { none: 0, partial: 1, full: 2 }, related = [...(K?.related.items ?? [])].sort((x, y) => (x.exempt ? rank[x.exempt] : 1) - (y.exempt ? rank[y.exempt] : 1));
  return (
    <>
      <Answer s={say("watch", b)} />
      <Checks />
      {K && K.top.length > 0 && <><H>{w.risks}</H><ol className="risks">{K.top.map((r, i) => <li key={i}><h3>{air(loc(r.title, u.lang))}</h3><p><Cited t={loc(r.why, u.lang)} at={proof(r as C)} /></p></li>)}</ol></>}
      {K && <><H>{w.related}</H>{related.length ? <ul className="links">{related.map((x, i) => <li key={i}><b className={x.exempt === "none" ? "red-t" : ""}>{x.exempt && w.exempt[x.exempt]}</b><Said x={x as Loc & C} /></li>)}</ul> : <p className="said">{chapter ? w.noRelated : w.noChapter}</p>}</>}
    </>
  );
}
/** Every check with its figures. Those with a finding come first, each with the reason the filing gives; the others are one line until asked for. */
function Checks() {
  const { b, w, lang } = useUi(), [rules, setRules] = useState(false), [all, setAll] = useState(false), S = b.S, cur = S?.currency ?? "RMB", raw = b.A.raw;
  const cols = [b.y, b.h].filter((i) => i >= 0), key = (i: number) => S?.periods[i]?.key;
  const point = (f: Flag, i: number): Point | undefined => (f.key === "equity" || f.key === "debt" ? S && f.points[dateOf(S, i)] : f.points.find((x) => x.period === key(i)));
  const at = (f: Flag, i: number): Fig | null => {
    const p = point(f, i);
    if (!p || p.value === null) return null;
    const v = p.value, like = f.unit === "money" ? together(cols.map((j) => { const x = point(f, j)?.value; return x == null ? null : x * b.mul; }), lang) : undefined;
    return { at: p.refs, t: f.unit === "money" ? money(v * b.mul, cur, lang, true, like) : f.unit === "days" ? daysText(v, lang) : f.unit === "x" ? w.times(v.toFixed(2)) : `${v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}%` };
  };
  const rule = (f: Flag) => {
    const r = w.rule, L = LIMITS;
    switch (f.key) {
      case "margin": return r.margin(L.margin.watch, L.margin.high);
      case "oneoff": return r.oneoff(L.oneoff.watch, L.oneoff.high);
      case "receivables": return r.receivables(L.receivables.watch, L.receivables.high);
      case "inventories": return r.inventories(L.inventories.watch, L.inventories.high, L.inventories.days);
      case "customers": return r.customers(L.customers.watch, L.customers.high, L.customers.single);
      case "suppliers": return r.suppliers(L.suppliers.watch, L.suppliers.high, L.suppliers.single);
      default: return r[f.key];
    }
  };
  const why = (f: Flag): (Loc & C)[] => {
    if (!raised(f)) return [];
    if (f.key === "oneoff") return oneoffs(b).map((x) => x.said as Loc & C);
    const said = (raw.risks?.because ?? []).filter((x) => x.key === f.key) as (Loc & C)[], who = f.key === "customers" ? raw.revenue?.customers.who : f.key === "suppliers" ? raw.revenue?.suppliers.who : null;
    return said.length ? said : who ? [who as Loc & C] : [];
  };
  const fine = b.F.filter((f) => f.level === "clear"), shown = b.F.filter((f) => all || f.level !== "clear"), span = cols.length + 2;
  const related = (raw.risks?.related.items ?? []) as (C & { exempt?: Exempt | null })[], kinds = (["none", "partial", "full"] as const).filter((k) => related.some((x) => x.exempt === k));
  return (
    <div className="scroll"><table className={`grid checks n${cols.length}`}>
      <thead><tr><th scope="col" className="ttl">{w.checks(b.F.length)}<button type="button" className="txt" aria-pressed={rules} onClick={() => setRules(!rules)}>{rules ? w.hideRules : w.rules}</button></th>{cols.map((i) => <th scope="col" key={i}><When k={key(i)!} /></th>)}<th scope="col">{w.judged}</th></tr></thead>
      {shown.map((f) => {
        // cash may cover the loans and the check still be raised: the wider gap is the reason then
        const y = why(f), wider = f.key === "debt" && raised(f) ? short(b) : [];
        return (
          <tbody key={f.key} className={f.level}>
            <tr>
              <th scope="row"><span>{w.flag[f.key]}</span>{rules && <small>{rule(f)}</small>}</th>
              {f.key === "related" ? <td colSpan={cols.length} className="cl">{kinds.length ? kinds.map((k, i) => <Fragment key={k}>{i > 0 && (b.zh ? "、" : ", ")}<F f={{ t: w.exemptN(k, related.filter((x) => x.exempt === k).length), at: related.filter((x) => x.exempt === k && x.c !== undefined).map((x) => ({ c: x.c! })) }} /></Fragment>) : <span className="nil">–</span>}</td>
                : cols.map((i) => { const m = moved(f, b, i); return <td key={i}><F f={at(f, i)} />{m && <small>{m}</small>}</td>; })}
              <td className="lv"><span>{w.level[f.level]}{raised(f) && <Mark kind="wave" />}</span></td>
            </tr>
            {(y.length > 0 || wider.length > 0) && <tr className="why"><td colSpan={span}>{wider.length > 0 && <p><T s={wider} /></p>}{y.map((x, i) => <p key={i}><Cited t={loc(x, lang)} at={proof(x)} /></p>)}</td></tr>}
          </tbody>
        );
      })}
      {fine.length > 0 && <tbody><tr><td colSpan={span} className="rest"><button type="button" className="more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? w.less : w.fine(fine.length)}</button></td></tr></tbody>}
    </table></div>
  );
}

/* ── against whom ── */
export function Rivals() {
  const u = useUi(), { b, w } = u, M = b.A.raw.market, P = b.A.raw.profile, [i, setI] = useState(0);
  if (!M) return null;
  const s = say("rivals", b), R = M.ranking[i];
  const cut = (x: string) => x.match(/^(.*?)\s*[（(](.*)[)）]$/)?.slice(1) ?? [x, ""];
  // a tab says only what sets its table apart: where, what, or by which measure. Several products in several places get a line each
  const of = M.ranking.map((r) => ({ ...market(r, u.lang), by: cut(loc(r.measure, u.lang))[0] })), sorts = (k: "product" | "place" | "by") => [...new Set(of.map((x) => x[k]))];
  const what = sorts("product"), lines = what.length > 1 && what.length < of.length ? what : [""], name = ({ product, place }: { product: string; place: string }) => [product, place].filter(Boolean).join(b.zh ? "，" : ", ");
  const label = (x: (typeof of)[number]) => upper(!x.place || (what.length > 1 && sorts("place").length < 2) ? x.product : what.length < 2 || lines.length > 1 ? x.place : name(x)), full = of[i] && name(of[i]);
  // the line above the table adds what its tab leaves out
  const told = of.length < 2 ? "" : lines.length > 1 ? full : label(of[i]), rest = [of[i]?.product, of[i]?.place].filter((x) => x && !told.toLowerCase().includes(x.toLowerCase()));
  const nameless = (x: { name: string }) => /^(?:Company|Peer|Competitor) [A-Z]\d?$/.test(x.name), widest = R ? Math.max(...R.rows.map(weight)) : 0;
  const me = (b.zh ? b.A.filing.short.zh : b.A.filing.short.en) || w.self;
  return (
    <>
      {s.length ? <Answer s={s} /> : <h1 className="ans" tabIndex={-1}>{w.noRivals}</h1>}
      {R && (
        <>
          {of.length > 1 && (
            <div className={`tabs${lines.length > 1 ? " lines" : ""}`} role="tablist">{lines.map((g) => <Fragment key={g}>
              {g && <span>{air(upper(g))}</span>}
              <div>{of.map((x, k) => (!g || x.product === g) && <button type="button" role="tab" key={k} aria-label={g ? name(x) : undefined} aria-selected={k === i} aria-controls="ranking" onClick={() => setI(k)}>{air(label(x))}{sorts("by").length > 1 && <small>{x.by}</small>}</button>)}</div>
            </Fragment>)}</div>
          )}
          <p className="unit over"><span>{[...rest, loc(R.measure, u.lang), b.zh ? `${R.year} 年` : R.year].filter(Boolean).map(air).join(b.zh ? " · " : ", ")}</span>{R.rows.some((r) => !r.self && nameless(r)) && <span>{w.others}</span>}</p>
          <ol className="rank" id="ranking" role="tabpanel" aria-label={full}>
            {R.rows.map((r, k) => {
              // a rival the filing leaves unnamed is known by what it is
              const who = r.who ? air(loc(r.who, u.lang)) : "", swap = nameless(r) && who;
              return (
                <li key={k} className={r.self ? "me" : ""}>
                  <span className="no">{r.rank}</span>
                  <span className="who">{r.self ? me : swap ? upper(who) : r.name}{(swap ? r.name : who) && <small>{swap ? air(r.name) : who}</small>}</span>
                  <span className="v"><F f={score(R, r as typeof r & C, b)} /></span>
                  <i style={{ width: widest ? `${(weight(r) / widest) * 100}%` : 0 }} />
                </li>
              );
            })}
          </ol>
        </>
      )}
      {M.size && <><H>{w.size}</H><Said x={M.size as Loc & C} /></>}
      {P && P.edge.length > 0 && <><H>{w.edge}</H>{P.edge.map((x, k) => <Said key={k} x={x as Loc & C} />)}</>}
      {M.rivals.length > 0 && <ul className="plain">{M.rivals.map((r, k) => <li key={k}><p className="said"><b>{r.name}</b> <Cited t={loc(r.what, u.lang)} at={proof(r as C)} /></p></li>)}</ul>}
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
  const s = say("money", b), like = together(D.uses.map((x) => inMillion(x.amount)), u.lang);
  const terms = [[w.control, D.control], [w.preipo, D.preipo]].filter(([, x]) => x) as [string, Loc & C][];
  return (
    <>
      {s.length > 0 && <Answer s={s} />}
      {D.uses.length > 0 && (
        <><H>{w.uses}</H><ul className="bar">{D.uses.map((x, i) => { const at = proof(x as C); return (
          <li key={i}><span>{air(loc(x.what, u.lang))}</span><span className="d">{x.amount && <F f={{ t: b.amountText(x.amount, like), at, id: "amount" }} />}</span><span className="r"><F f={x.pct ? { t: x.pct, at } : null} /></span><i style={{ width: `${num(x.pct) ?? 0}%` }} /></li>); })}</ul></>
      )}
      {D.investors.length ? <Investors doc={doc} /> : <><H>{w.investors}</H><p className="said">{w.noInvestors}</p></>}
      {D.holders.length > 0 && (
        <table className="grid hold"><thead><tr><th scope="col" className="ttl">{w.holders}</th><th scope="col">{w.before}</th><th scope="col">{w.after}</th></tr></thead>
          <tbody>{D.holders.map((x, i) => { const at = proof(x as C), zh = b.zh && x.zh, en = x.name.replace(/^(?:Mr|Ms|Mrs|Dr)\.? (?=\S+[ ,]\S)/, ""); return (
            <tr key={i}><th scope="row">{zh || en}{zh && <em>{en}</em>}<small><Tx t={loc(x.role, u.lang)} /> <Odd at={at} /></small></th><td><F f={x.before ? { t: x.before, at } : null} /></td><td><F f={x.after ? { t: x.after, at, id: "after" } : null} /></td></tr>); })}</tbody></table>
      )}
      {terms.length > 0 && <dl className="notes">{terms.map(([k, x]) => <div key={k}><dt>{k}</dt><dd><Cited t={loc(x, u.lang)} at={proof(x)} /></dd></div>)}</dl>}
    </>
  );
}

function Investors({ doc }: { doc: Doc }) {
  const u = useUi(), { b, w } = u, D = b.A.raw.deal!, words = useWords(), here = b.A.filing.code;
  const [ix, setIx] = useState<Index | null>(null), [all, setAll] = useState(false), [open, setOpen] = useState<number | null>(null);
  useEffect(() => { let on = true; investorIndex().then((x) => on && setIx(x), () => {}); return () => { on = false; }; }, []);
  const said = (s: { id: string }, code: string) => words[`${s.id}_${code}`];
  const list = D.investors.map((x, i) => {
    const m = ix ? match(x.name, x.group, ix.investors, x.zh ?? null) : null, same = m?.same ?? null, key = same ? `${same.id}_${doc.code}` : "", word = same ? said(same, doc.code) : undefined;
    // a filing whose investor was said to be another one no longer counts
    const others = same && word?.v !== "no" ? same.seen.filter((s) => s.code !== here && said(same, s.code)?.v !== "no") : [];
    return { i, x: x as typeof x & C & { wc?: number | null; wc2?: number }, m, same, key, word, id: word?.v === "no" ? word.id! : same?.id ?? "", others };
  });
  type Item = (typeof list)[number];
  // members of one group stand together under their sum, as the filing counts them; the largest share comes first
  const hk = list.every(({ x }) => num(x.hkd_million) !== null), blocks: { group: string | null; items: Item[]; pct: number }[] = [];
  for (const it of list) { const g = it.x.group, mine = g ? blocks.find((k) => k.group === g) : undefined, p = num(it.x.pct_offer) ?? 0; if (mine) { mine.items.push(it); mine.pct += p; } else blocks.push({ group: g, items: [it], pct: p }); }
  blocks.sort((a, c) => c.pct - a.pct);
  const worth = (its: Item[]): { v: number; cur: string } | null => {
    if (hk) return { v: its.reduce((n, { x }) => n + num(x.hkd_million)!, 0), cur: "HKD" };
    const cur = its[0].x.currency; return its.every(({ x }) => x.currency === cur && inMillion(x.amount) !== null) ? { v: its.reduce((n, { x }) => n + inMillion(x.amount)!, 0), cur } : null;
  };
  const like = together(blocks.map((k) => worth(k.items)?.v ?? null), u.lang), text = (its: Item[]) => { const a = worth(its); return a ? money(a.v, a.cur, u.lang, false, like) : its.length === 1 ? b.amountText(its[0].x.amount) : "–"; };
  const seen = (it: Item) => new Set(it.others.map((s) => s.code)).size;
  // the first investor that is also in another filing is open on arrival: it shows what the index is for
  const cut = all ? blocks : blocks.slice(0, 8), first = cut.flatMap((k) => k.items).find((it) => it.others.length)?.i ?? -1, shown = open ?? first;
  const filingName = (code: string) => { const n = ix!.names[code]; return (b.zh && n?.zh) || n?.en || code; };
  const row = (it: Item, member: boolean) => {
    const { x, m, same, key, word, id, others, i } = it, at = [{ c: x.c! }], k = keyOf(at), on = u.sel?.key === k, isOpen = i === shown, zh = b.zh && x.zh ? shortZh(x.zh) : "", n = seen(it);
    const say = (v: "yes" | "no" | null) => { setOpen(i); tell(key, v, ix!.investors); };
    return (
      <li key={i} className={member ? "in" : ""}>
        <button type="button" className="row" aria-pressed={on} aria-expanded={isOpen} onClick={() => { u.pick({ key: k, at }); setOpen(isOpen && on ? -1 : i); }}>
          <span className="nm"><b>{zh || x.short}</b>{zh && <small>{x.short}</small>}{x.holder && <small className="tag">{w.holder}</small>}{n > 0 && <small className="tag">{w.alsoN(n)}</small>}</span>
          <span className="r">{text([it])}</span><span className="r">{x.pct_offer ?? "–"}</span>
          {on && <Mark kind="row" id={k} go={u.fresh} />}
        </button>
        {isOpen && (
          <div className="inside">
            <p className="full"><b>{x.name}</b>{x.zh && b.zh && <span>{x.zh}</span>}<br /><Cited t={loc(x.who, u.lang)} at={proof({ c: x.wc ?? undefined, c2: x.wc2 })} /></p>
            <p className="full fine">{b.amountText(x.amount) !== text([it]) && <span>{b.amountText(x.amount)}</span>}<span>{id || (ix ? w.fresh : "")}</span></p>
            {others.length > 0 && (
              <div className="also"><p>{w.alsoIn}</p><ul>{others.map((s, n) => { const f = ix!.names[s.code]; return <li key={n}><a href={f?.sample ? `#${s.code}-money` : `${f?.url}#page=${s.p}`} {...(f?.sample ? {} : { target: "_blank", rel: "noreferrer" })}>{filingName(s.code)}</a><span>{s.code}</span><span>{b.amountText(s.amount)}</span><span>{s.pct}</span></li>; })}</ul></div>
            )}
            {same && word && <div className="yn"><span role="status">{word.v === "yes" ? w.confirmed : `${w.split} ${word.id}`}{word.here && <> <small>{w.hereOnly}</small></>}</span><button type="button" className="txt" onClick={() => say(null)}>{w.undo}</button></div>}
            {same && !word && others.length > 0 && <div className="yn"><p>{air(w.sameAsk(n, same.zh && b.zh ? shortZh(same.zh) : x.short))}</p><button type="button" onClick={() => say("yes")}>{w.same}</button><button type="button" onClick={() => say("no")}>{w.notSame}</button></div>}
            {ix && same && !others.length && !word && <p className="full">{w.only}</p>}
            {!x.group && !!m?.maybe.length && <p className="full">{w.maybe}{b.zh ? "：" : ": "}{m.maybe.slice(0, 3).map((e) => (e.zh && b.zh ? e.zh : e.name)).join(b.zh ? "；" : "; ")}</p>}
          </div>
        )}
      </li>
    );
  };
  return (
    <>
      <div className="h ih"><h2>{w.investors}</h2><small>{w.amount}</small><small>{w.ofOffer}</small></div>
      <ul className="inv">
        {cut.flatMap((k) => {
          if (k.items.length < 2) return [row(k.items[0], false)];
          const at = k.items.map(({ x }) => ({ c: x.c! })), id = keyOf(at), on = u.sel?.key === id;
          return [
            <li key={k.group}><button type="button" className="row" aria-pressed={on} onClick={() => u.pick({ key: id, at, how: k.items.map(({ x }) => x.pct_offer).join(" + ") })}>
              <span className="nm"><b>{k.group}</b><small className="tag">{w.parts(k.items.length)}</small></span><span className="r">{text(k.items)}</span><span className="r">{k.pct.toFixed(2)}%</span>{on && <Mark kind="row" id={id} go={u.fresh} />}
            </button></li>,
            ...k.items.map((it) => row(it, true)),
          ];
        })}
      </ul>
      {blocks.length > 8 && <button type="button" className="more" onClick={() => setAll(!all)}>{all ? w.less : w.allOf(blocks.length)}</button>}
      <p className="unit">{D.basis && <span><Tx t={loc(D.basis, u.lang)} /></span>}{ix && <span>{w.indexed(ix.filings)}</span>}</p>
    </>
  );
}

export const SECTION: Record<View, (p: { doc: Doc }) => ReactNode> = { company: Company, earns: Earns, results: Results, watch: Watch, rivals: Rivals, money: Money };
