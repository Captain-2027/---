import type { Box, Chapter, Page } from "./types.ts";
import type { Loc, Proof, Raw, Row } from "./schema.ts";
import { findProse, findQuote, findRow } from "./locate.ts";
import { inMillion, num, toMillion } from "./num.ts";
import { loose } from "./told.ts";

/**
 * Where an item is printed. `boxes` mark the passage or the row, `cells` the single figures of a row, `pct` the percentages printed between them.
 * `odd`: figures of the sentence, as written in each language, that are printed on none of its pages.
 */
export type Cite = { p: number; q: string; boxes: Box[]; cells?: (Box | null)[]; pct?: (Box | null)[]; odd?: { zh: string[]; en: string[] } };
export type Check = { key: string; ok: boolean; detail: string; period?: string };
export type Drop = { what: string; why: "not found" | "label" ; p: number; q: string };

export type Filing = {
  code: string; name: { en: string; zh: string }; short: { en: string; zh: string };
  url: string | null; published: string | null; pages: number;
  labels: (string | null)[]; chapters: Chapter[];
};

/** Raised when answers change shape. An analysis kept in the browser from before that is made again, not shown in part. */
export const VERSION = 2;
/** Every proven item gets `c`, an index into `cites`, and `c2` (`c3`) if it needs more places. Items without full proof are removed and listed in `dropped`. */
export type Analysis = { v: typeof VERSION; filing: Filing; raw: Partial<Raw>; cites: Cite[]; checks: Check[]; dropped: Drop[]; moved: number };

const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;

export function assemble(input: Partial<Raw>, pages: Page[], filing: Filing): Analysis {
  const raw = structuredClone(input) as Partial<Raw>;
  const cites: Cite[] = [];
  const dropped: Drop[] = [];
  let moved = 0;

  const at = (n: number) => pages[n - 1];
  const order = (n: number) => [n, n + 1, n - 1, n + 2, n - 2].filter((x) => x >= 1 && x <= pages.length);

  /** Quote on the stated page, else on a neighbour, else anywhere: models are sometimes one page off. */
  function quote(p: number, q: string): number | null {
    for (const n of order(p)) {
      const h = at(n) && findQuote(at(n), q);
      if (h) { if (n !== p) moved++; return cites.push({ p: n, q, boxes: h.boxes }) - 1; }
    }
    if (q.replace(/\W/g, "").length > 40) for (const pg of pages) {
      const h = findQuote(pg, q);
      if (h?.exact) { moved++; return cites.push({ p: pg.n, q, boxes: h.boxes }) - 1; }
    }
    return null;
  }
  function row(p: number, label: string, values: (string | null)[], below = 0, prose = false): number | null {
    for (const find of prose ? [findRow, findProse] : [findRow]) for (const n of order(p)) {
      const h = at(n) && (find === findRow ? findRow(at(n), label, values, n === p ? below : 0) : find(at(n), label, values));
      if (h?.label) { if (n !== p) moved++; return cites.push({ p: n, q: label, boxes: h.row, cells: h.cells }) - 1; }
    }
    return null;
  }
  type Kept = { c: number; c2?: number; c3?: number };
  const pagesOf = (x: Partial<Kept>) => [x.c, x.c2, x.c3].flatMap((c) => (c === undefined ? [] : [at(cites[c].p)]));
  const keepSaid = <T extends Proof>(x: (T & { p3?: number | null; q3?: string | null }) | null | undefined, what: string): (T & Kept) | null => {
    if (!x) return null;
    const before = cites.length, off = moved, out: any = { ...x };
    // half a proof is none: a sentence whose second fact cannot be found goes as a whole
    for (const [p, q, c, n] of [[x.p, x.q, "c", "p"], [x.p2 ?? x.p, x.q2, "c2", "p2"], [x.p3 ?? x.p, x.q3, "c3", "p3"]] as const) {
      if (c !== "c" && (!q?.trim() || q === x.q)) continue;
      const k = quote(p, q!);
      if (k === null) { cites.length = before; moved = off; dropped.push({ what, why: "not found", p, q: q! }); return null; }
      out[c] = k; out[n] = cites[k].p;
    }
    figures(out.c, pagesOf(out), out, out.why, out.what, out.role);
    return out;
  };
  /** A figure the model wrote that its pages do not print stays in the sentence and is marked there. */
  const figures = (c: number, ps: Page[], ...texts: (Loc | undefined)[]) => {
    const odd = (l: "zh" | "en") => texts.flatMap((t) => (t?.[l] ? loose(t[l]!, ps) : [])), zh = odd("zh"), en = odd("en");
    if (zh.length || en.length) cites[c].odd = { zh, en };
  };
  /** A single figure of a table has no sentence to stand in: when its pages do not print it, it goes. */
  const cell = <T extends Partial<Kept>>(x: T, k: keyof T & string, what: string): boolean => {
    const v = x[k] as string | null | undefined;
    if (!v || !loose(k === "hkd_million" ? `${v} million` : v, pagesOf(x)).length) return true;
    dropped.push({ what: `${what}.${k}`, why: "not found", p: cites[x.c!].p, q: v });
    return false;
  };
  const list = <T extends Proof>(xs: T[] | undefined, what: string) =>
    (xs ?? []).map((x, i) => keepSaid(x, `${what}[${i}]`)).filter(Boolean) as (T & Kept)[];
  const rows = <T extends Row>(xs: T[] | undefined, what: string, below = 0, prose = false) =>
    (xs ?? []).filter((x) => x.values.some(Boolean)).flatMap((x) => {
      const c = row(x.p, x.row, x.values, below, prose);
      if (c === null) { dropped.push({ what: `${what}.${(x as any).key ?? x.row}`, why: "not found", p: x.p, q: `${x.row} | ${x.values.join(" ")}` }); return []; }
      return [{ ...x, c, p: cites[c].p }];
    }) as (T & { c: number })[];

  const P = raw.profile as any;
  if (P) {
    P.what = keepSaid(P.what, "what"); P.status = list(P.status, "status"); P.model = keepSaid(P.model, "model");
    P.products = list(P.products, "products"); P.edge = list(P.edge, "edge");
    // the terms often stand in a small table, where a note mark or a second price falls between the label and the figure
    P.offer = (P.offer ?? []).flatMap((x: any, i: number) => {
      const at = quote(x.p, x.q), figures = x.value.match(/(?:HK\$|US\$|RMB)?\d[\d,]*(?:\.\d+)?/g) ?? [], label = x.q.split(/(?:HK\$|US\$|RMB)?\d/)[0].trim();
      const c = at ?? (figures.length && label ? row(x.p, label, figures) : null);
      if (c === null) { dropped.push({ what: `offer.${x.key}`, why: "not found", p: x.p, q: x.q }); return []; }
      return [{ ...x, c, p: cites[c].p }];
    }).filter((x: any) => cell(x, "value", `offer.${x.key}`));
  }
  const R = raw.revenue as any;
  if (R) {
    for (const k of ["by_product", "by_region"]) if (R[k]) {
      // percentages stand between the amounts, so the row is found by amounts and shares interleaved
      const mix = (x: any) => {
        const v: (string | null)[] = [], hasPct = Array.isArray(x.pct) && x.pct.some(Boolean), hasVal = x.values.some(Boolean);
        x.values.forEach((a: any, i: number) => { if (hasVal) v.push(a); if (hasPct) v.push(x.pct[i]); });
        return { v, step: (hasVal ? 1 : 0) + (hasPct ? 1 : 0), off: 0 };
      };
      const keep: any[] = [];
      for (const x of R[k].rows) {
        const { v, step } = mix(x);
        let c = row(x.p, x.row, v);
        let st = step;
        if (c === null && x.values.some(Boolean)) { c = row(x.p, x.row, x.values); st = 1; }
        if (c === null) { dropped.push({ what: `${k}.${x.row}`, why: "not found", p: x.p, q: `${x.row} | ${v.join(" ")}` }); continue; }
        const all = cites[c].cells!, amounts = x.values.some(Boolean);
        if (st > 1) { cites[c].cells = all.filter((_, i) => i % 2 === 0); cites[c].pct = all.filter((_, i) => i % 2 === 1); }
        else if (!amounts) cites[c].pct = all;
        keep.push({ ...x, c });
      }
      R[k].rows = keep;
      const t = R[k].total;
      // two breakdowns on one page end in the same total: take the one under these rows
      const last = keep.length ? cites[keep[keep.length - 1].c] : null;
      if (t) R[k].total = rows([t], k, last && last.p === t.p ? last.boxes[0][1] : 0)[0] ?? null;
      if (!keep.length) R[k] = null;
    }
    for (const k of ["customers", "suppliers"]) if (R[k]) {
      for (const n of ["top1", "top5"]) R[k][n] = list(R[k][n], `${k}.${n}`).filter((x: any) => cell(x, "pct", `${k}.${n}.${x.period}`));
      R[k].who = keepSaid(R[k].who, `${k}.who`);
    }
  }
  const F = raw.statements as any;
  if (F) { F.pl = rows(F.pl, "pl"); F.bs = rows(F.bs, "bs"); F.cf = rows(F.cf, "cf"); F.ratios = rows(F.ratios, "ratios", 0, true); F.special = (F.special ?? []).map((x: any, i: number) => ({ ...x, said: keepSaid(x.said, `special[${i}]`) })).filter((x: any, i: number) => x.said && cell({ ...x.said, amount: x.amount }, "amount", `special[${i}]`)); F.adjusted = F.adjusted ? rows([F.adjusted], "adjusted")[0] ?? null : null; }
  const K = raw.risks as any;
  if (K) { K.top = list(K.top, "risks"); K.recent = list(K.recent, "recent"); K.because = list(K.because, "because"); if (K.related) K.related.items = list(K.related.items, "related"); }
  const M = raw.market as any;
  if (M) {
    M.size = keepSaid(M.size, "size"); M.rivals = list(M.rivals, "rivals");
    M.ranking = (M.ranking ?? []).map((r: any) => ({ ...r, rows: r.rows.flatMap((x: any) => {
      // by its share, else by the figure it is ranked by, else by rank and name alone
      const v = x.share ?? x.value ?? null, c = v ? row(r.p, x.name, [v]) : quote(r.p, `${x.rank} ${x.name}`);
      if (c === null) { dropped.push({ what: `ranking.${x.name}`, why: "not found", p: r.p, q: `${x.name} | ${v}` }); return []; }
      return [{ ...x, c }];
    }) })).filter((r: any) => r.rows.length);
  }
  const D = raw.deal as any;
  if (D) {
    D.net = keepSaid(D.net, "net"); D.control = keepSaid(D.control, "control"); D.uses = list(D.uses, "uses"); D.holders = list(D.holders, "holders"); D.preipo = keepSaid(D.preipo, "preipo"); D.total = keepSaid(D.total, "total");
    if (D.total && !cell(D.total, "amount", "total")) D.total = null;
    for (const x of D.uses) for (const k of ["pct", "amount"]) if (!cell(x, k, "uses")) x[k] = null;
    for (const x of D.holders) for (const k of ["before", "after"]) if (!cell(x, k, x.name)) x[k] = null;
    D.investors = (D.investors ?? []).flatMap((x: any) => {
      const c = row(x.p, x.short, [x.shares, x.pct_offer].filter(Boolean));
      if (c === null) { dropped.push({ what: `investor.${x.short}`, why: "not found", p: x.p, q: `${x.short} | ${x.shares} ${x.pct_offer}` }); return []; }
      for (const k of ["amount", "hkd_million"]) if (!cell({ ...x, c }, k, x.short)) x[k] = k === "amount" ? "" : null;
      const who = keepSaid({ ...x.who, p: x.who_p, q: x.who_q, p2: x.who_p2, q2: x.who_q2 }, `investor.${x.short}.who`);
      return [{ ...x, c, wc: who?.c ?? null, ...(who?.c2 === undefined ? {} : { wc2: who.c2 }) }];
    });
  }
  return { v: VERSION, filing, raw, cites, checks: sums(raw), dropped, moved };
}

/** Arithmetic the filing must satisfy. A failed check is shown to the user next to the figures. */
export function sums(raw: Partial<Raw>): Check[] {
  const out: Check[] = [];
  const add = (key: string, period: string | undefined, a: number | null, b: number | null, tol: number) => {
    if (a === null || b === null) return;
    out.push({ key, period, ok: near(a, b, tol), detail: `${a.toLocaleString("en-US")} / ${b.toLocaleString("en-US")}` });
  };
  const S = raw.statements, R = raw.revenue;
  if (S) {
    const pl = (k: string, i: number) => num(S.pl.find((x) => x.key === k)?.values[i]);
    const bs = (k: string, i: number) => num(S.bs.find((x) => x.key === k)?.values[i]);
    S.periods.forEach((p, i) => {
      const rev = pl("revenue", i), cost = pl("cost", i);
      if (rev !== null && cost !== null) add("gross", p.key, rev - Math.abs(cost), pl("gross_profit", i), 2);
      const pbt = pl("profit_before_tax", i), tax = pl("tax", i), profit = pl("profit", i);
      if (pbt !== null && tax !== null && profit !== null) {
        // tax is printed as a charge in brackets, or as a credit without
        const sum = near(pbt + tax, profit, 2) ? pbt + tax : pbt - tax;
        add("profit", p.key, sum, profit, 2);
      }
    });
    S.dates.forEach((d, i) => {
      const ca = bs("current_assets", i), na = bs("noncurrent_assets", i), ta = bs("total_assets", i);
      if (ca !== null && na !== null) add("assets", d.key, ca + na, ta, 2);
      const cl = bs("current_liabilities", i), nl = bs("noncurrent_liabilities", i), tl = bs("total_liabilities", i) ?? (cl !== null && nl !== null ? cl + nl : null);
      if (cl !== null && nl !== null) add("liabilities", d.key, cl + nl, bs("total_liabilities", i), 2);
      const eq = bs("total_equity", i);
      const assets = ta ?? (ca !== null && na !== null ? ca + na : null);
      if (assets !== null && tl !== null && eq !== null) add("balance", d.key, tl + eq, assets, 2);
    });
  }
  if (R) for (const k of ["by_product", "by_region"] as const) {
    const s = R[k]; if (!s) continue;
    R.periods.forEach((p, i) => {
      const main = s.rows.filter((r) => !r.sub).map((r) => num(r.values[i]));
      const tot = num(s.total?.values[i]);
      if (tot !== null && main.length && main.some((x) => x !== null)) add(k, p, main.reduce((a: number, b) => a + (b ?? 0), 0), tot, Math.max(2, Math.abs(tot) * 2e-5));
      if (S && k === "by_product" && tot !== null) {
        const j = S.periods.findIndex((x) => x.key === p);
        const rev = j >= 0 ? num(S.pl.find((x) => x.key === "revenue")?.values[j]) : null;
        if (rev !== null) {
          const a = tot * toMillion(R.unit), all = rev * toMillion(S.unit), tol = Math.max(0.06, Math.abs(all) * 2e-5);
          // a table may cover one part of revenue; its printed percentages then say how much
          const part = all * s.rows.filter((r) => !r.sub).reduce((n, r) => n + (num(r.pct[i]) ?? 0), 0) / 100;
          if (!near(a, all, tol) && part && near(a, part, all * 0.01)) add("revenue_match", p, a, part, all * 0.01);
          else add("revenue_match", p, a, all, tol);
        }
      }
    });
  }
  const D = raw.deal;
  if (D?.investors?.length && D.total) {
    const cur = D.total.currency;
    const vals = D.investors.map((x) => (x.currency === cur ? inMillion(x.amount) : cur === "HKD" ? num(x.hkd_million) : null));
    const alt = D.investors.map((x) => num(x.hkd_million));
    const use = vals.every((v) => v !== null) ? vals : cur === "HKD" && alt.every((v) => v !== null) ? alt : null;
    const t = inMillion(D.total.amount);
    if (use && t !== null) add("investors", undefined, Math.round(use.reduce((a: number, b) => a + b!, 0) * 100) / 100, t, Math.max(0.2, t * 0.002));
  }
  if (D?.uses?.length && D.uses.every((u) => u.pct)) add("uses", undefined, Math.round(D.uses.reduce((a, u) => a + (num(u.pct) ?? 0), 0) * 10) / 10, 100, 0.6);
  return out;
}

/** Add the result of one more task. Its references are moved behind those already there, so nothing on screen changes its number. */
export function join(a: Analysis, b: Analysis): Analysis {
  const n = a.cites.length;
  const move = (x: any): any => (Array.isArray(x) ? x.map(move) : x && typeof x === "object"
    ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, /^(c[23]?|wc2?)$/.test(k) && typeof v === "number" ? v + n : move(v)])) : x);
  const raw = { ...a.raw, ...move(b.raw) };
  return { ...a, raw, cites: [...a.cites, ...b.cites], checks: sums(raw), dropped: [...a.dropped, ...b.dropped], moved: a.moved + b.moved };
}
