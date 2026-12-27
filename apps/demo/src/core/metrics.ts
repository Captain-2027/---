import type { Raw, Statements } from "./schema.ts";
import { inMillion, num, toMillion } from "./num.ts";

/**
 * Ratios and warning signs. Everything here is arithmetic on printed figures; the model is not involved.
 * A ratio the filing prints is preferred to our own, so the reader finds the same number on the page.
 * The thresholds are working values and still need a finance review (see docs/03-demo).
 */
export type Series = (number | null)[];
/** Where a figure is printed: an index into `cites`, and the cell when the cite is a table row (`pct`: the percentage beside it). */
export type Ref = { c: number; k?: number; pct?: true };
export type Point = { period: string; value: number | null; refs: Ref[]; printed: boolean };
export type RatioKey = "growth" | "gross_margin" | "net_margin" | "roe" | "liabilities" | "receivable_days" | "inventory_days" | "current_ratio" | "gearing";
export type Ratio = { key: RatioKey; unit: "%" | "days" | "x"; points: Point[] };

type Part = "pl" | "bs" | "cf";
const rowOf = (S: Statements | undefined, part: Part, key: string) => S?.[part].find((x) => x.key === key) as (Statements["pl"][number] & { c?: number }) | undefined;

export function line(S: Statements | undefined, part: Part, key: string): Series {
  const r = rowOf(S, part, key);
  const n = part === "bs" ? S?.dates.length : S?.periods.length;
  return Array.from({ length: n ?? 0 }, (_, i) => num(r?.values[i]));
}
export function refs(S: Statements, part: Part, key: string, i: number): Ref[] {
  const r = rowOf(S, part, key);
  return r?.c !== undefined && i >= 0 && r.values[i] != null ? [{ c: r.c, k: i }] : [];
}
export const printed = (S: Statements, part: Part, key: string, i: number): string | null => (i < 0 ? null : rowOf(S, part, key)?.values[i] ?? null);

/** The same period one year earlier: FY against FY, a part year against the part year of equal length. */
export function prior(S: Statements, i: number): number {
  const p = S.periods[i];
  if (!p) return -1;
  const y = Number(p.end.slice(0, 4)) - 1;
  return S.periods.findIndex((q) => q.months === p.months && Number(q.end.slice(0, 4)) === y);
}
export const latestYear = (S: Statements) => S.periods.reduce((b, p, i) => (p.months === 12 ? i : b), -1);
export const latestPart = (S: Statements) => S.periods.reduce((b, p, i) => (p.months < 12 && p.end > (S.periods[latestYear(S)]?.end ?? "") ? i : b), -1);

const round = (x: number, d = 1) => Math.round(x * 10 ** d) / 10 ** d;
const pct = (a: number | null, b: number | null): number | null => (a === null || b === null || b === 0 ? null : (a / b) * 100);

/** Balance sheet column for the end of a period, and for the day before it began. */
export const dateOf = (S: Statements, i: number) => S.dates.findIndex((d) => d.end === S.periods[i]?.end);
export const openOf = (S: Statements, i: number) => {
  const p = S.periods[i];
  if (!p) return -1;
  const y = Number(p.end.slice(0, 4));
  const start = p.months === 12 ? `${y - 1}${p.end.slice(4)}` : null;
  return S.dates.findIndex((d) => (start ? d.end === start : d.end < p.end && d.end.slice(0, 4) === String(y - 1)));
};

export function totalLiabilities(S: Statements): Series {
  const t = line(S, "bs", "total_liabilities"), c = line(S, "bs", "current_liabilities"), n = line(S, "bs", "noncurrent_liabilities");
  return t.map((v, i) => v ?? (c[i] !== null && n[i] !== null ? c[i]! + n[i]! : c[i] !== null && !rowOf(S, "bs", "noncurrent_liabilities") ? c[i] : null));
}
export function totalAssets(S: Statements): Series {
  const t = line(S, "bs", "total_assets"), c = line(S, "bs", "current_assets"), n = line(S, "bs", "noncurrent_assets");
  return t.map((v, i) => v ?? (c[i] !== null && n[i] !== null ? c[i]! + n[i]! : null));
}

/** A ratio the filing prints, lined up with our periods. Null when it is not disclosed. */
export function disclosed(S: Statements, key: string): (Point | null)[] | null {
  const r = S.ratios.find((x) => x.key === key) as (Statements["ratios"][number] & { c?: number }) | undefined;
  if (!r) return null;
  const out = S.periods.map((p) => {
    const k = r.periods.indexOf(p.key), value = k < 0 ? null : num(r.values[k]);
    return value === null || r.c === undefined ? null : { period: p.key, value, refs: [{ c: r.c, k }], printed: true };
  });
  return out.some(Boolean) ? out : null;
}

export function ratios(S: Statements): Ratio[] {
  const rev = line(S, "pl", "revenue"), gp = line(S, "pl", "gross_profit"), np = line(S, "pl", "profit");
  const eq = line(S, "bs", "total_equity"), rec = line(S, "bs", "receivables"), inv = line(S, "bs", "inventories"), cost = line(S, "pl", "cost"), ta = totalAssets(S), tl = totalLiabilities(S);
  const has = (key: string) => rowOf(S, "bs", key) !== undefined;
  const make = (key: RatioKey, unit: Ratio["unit"], f: (i: number) => number | null, at: (i: number) => Ref[], d = 1, own = true): Ratio => {
    const said = disclosed(S, key);
    return { key, unit, points: S.periods.map((p, i) => {
      // some filings double a half year's return without saying so: a part year is not set beside full years
      const s = key === "roe" && p.months !== 12 ? null : said?.[i];
      if (s) return s;
      const v = own ? f(i) : null;
      // a day more or less is nothing in ninety, and a lot in three
      return { period: p.key, value: v === null || !Number.isFinite(v) ? null : round(v, unit === "days" && v >= 10 ? 0 : d), refs: v === null ? [] : at(i), printed: false };
    }) };
  };
  const all: Ratio[] = [
    make("growth", "%", (i) => { const j = prior(S, i); return j < 0 || rev[i] === null || !rev[j] ? null : (rev[i]! / rev[j]! - 1) * 100; },
      (i) => [...refs(S, "pl", "revenue", i), ...refs(S, "pl", "revenue", prior(S, i))]),
    make("gross_margin", "%", (i) => pct(gp[i], rev[i]), (i) => [...refs(S, "pl", "gross_profit", i), ...refs(S, "pl", "revenue", i)]),
    make("net_margin", "%", (i) => pct(np[i], rev[i]), (i) => [...refs(S, "pl", "profit", i), ...refs(S, "pl", "revenue", i)]),
    // profit over the average of opening and closing equity; not annualised, so part years stay empty
    make("roe", "%", (i) => {
      if (S.periods[i].months !== 12) return null;
      const a = eq[dateOf(S, i)] ?? null, b = eq[openOf(S, i)] ?? null;
      return a === null || b === null || a <= 0 || b <= 0 ? null : pct(np[i], (a + b) / 2);
    }, (i) => [...refs(S, "pl", "profit", i), ...refs(S, "bs", "total_equity", openOf(S, i)), ...refs(S, "bs", "total_equity", dateOf(S, i))]),
    make("liabilities", "%", (i) => { const d = dateOf(S, i); return d < 0 ? null : pct(tl[d], ta[d]); }, (i) => {
      const d = dateOf(S, i);
      return [...(has("total_liabilities") ? ["total_liabilities"] : ["current_liabilities", "noncurrent_liabilities"]), ...(has("total_assets") ? ["total_assets"] : ["current_assets", "noncurrent_assets"])]
        .flatMap((k) => refs(S, "bs", k, d));
    }),
    make("receivable_days", "days", (i) => {
      const d = dateOf(S, i), o = openOf(S, i), a = rec[d] ?? null;
      if (d < 0 || a === null || !rev[i]) return null;
      const avg = o >= 0 && rec[o] !== null ? (a + rec[o]!) / 2 : a;
      return (avg / rev[i]!) * S.periods[i].months * (365 / 12);
    }, (i) => [...refs(S, "bs", "receivables", openOf(S, i)), ...refs(S, "bs", "receivables", dateOf(S, i)), ...refs(S, "pl", "revenue", i)]),
    make("inventory_days", "days", (i) => {
      const d = dateOf(S, i), o = openOf(S, i), a = inv[d] ?? null, c = cost[i];
      if (d < 0 || a === null || !c) return null;
      const avg = o >= 0 && inv[o] !== null ? (a + inv[o]!) / 2 : a;
      return (avg / Math.abs(c)) * S.periods[i].months * (365 / 12);
    }, (i) => [...refs(S, "bs", "inventories", openOf(S, i)), ...refs(S, "bs", "inventories", dateOf(S, i)), ...refs(S, "pl", "cost", i)]),
    // these are shown only when the filing prints them
    make("current_ratio", "x", () => null, () => [], 1, false),
    make("gearing", "%", () => null, () => [], 1, false),
  ];
  return all.filter((r) => r.points.some((p) => p.value !== null));
}

export type FlagKey = "loss" | "cash" | "equity" | "debt" | "margin" | "oneoff" | "receivables" | "inventories" | "customers" | "suppliers" | "related";
export type Level = "high" | "watch" | "clear" | "unknown";
export type Flag = {
  key: FlagKey; level: Level; unit: "%" | "days" | "money" | "x" | "none";
  /** Figures behind the check, oldest first. */
  points: Point[];
};

/** Limits used by the checks. Shown in the interface next to each check. */
export const LIMITS = {
  margin: { watch: 2, high: 5 },          // points of gross margin lost against the year before
  oneoff: { watch: 20, high: 50 },        // % of profit before tax: either way, and from gains
  // Turnover days follow the season, so those of a part year can only call for a look; a warning rests on a full year.
  receivables: { watch: 90, high: 150 },  // days
  inventories: { watch: 20, high: 50, days: 10 }, // % more turnover days than in the year before; fewer than ten days more do not count
  customers: { watch: 30, high: 50, single: 30 }, // % of revenue: five largest, five largest, largest
  suppliers: { watch: 50, high: 70, single: 50 }, // % of purchases; makers of goods often buy from few
};
const over = (v: number | null | undefined, l: { watch: number; high: number }): Level =>
  v === null || v === undefined ? "unknown" : v >= l.high ? "high" : v >= l.watch ? "watch" : "clear";
/** The level of a full year, raised to "watch" if the part year after it is over the limit. */
const season = (year: number | null | undefined, part: number | null | undefined, l: { watch: number; high: number }): Level => {
  const a = over(year, l), b = over(part, l);
  return a === "high" || a === "watch" ? a : b === "high" || b === "watch" ? "watch" : a === "unknown" ? b : a;
};

type WithC = { c?: number };
type Trade = Raw["revenue"]["customers"];
const share = (key: "customers" | "suppliers", x: Trade): Flag => {
  const a = num(x.top5.at(-1)?.pct), b = num(x.top1.at(-1)?.pct), L = LIMITS[key];
  return {
    key, unit: "%", level: a === null && b === null ? "unknown" : (b ?? 0) >= L.single ? "high" : over(a ?? 0, L),
    points: x.top5.map((s) => ({ period: s.period, value: num(s.pct), refs: (s as WithC).c === undefined ? [] : [{ c: (s as WithC).c! }], printed: true })),
  };
};

/** Money at hand against borrowings due within a year, at each balance sheet date. */
export function cover(S: Statements): Point[] {
  const cash = line(S, "bs", "cash"), put = line(S, "bs", "investments"), due = line(S, "bs", "borrowings_current");
  return S.dates.map((d, i) => ({
    period: d.key, printed: false, value: cash[i] === null || !due[i] ? null : round((cash[i]! + (put[i] ?? 0)) / Math.abs(due[i]!), 2),
    refs: ["cash", "investments", "borrowings_current"].flatMap((k) => refs(S, "bs", k, i)),
  }));
}
/** What one-off items did to the result, gains less losses, against profit or loss before tax. Below zero when they lowered it. */
export function oneoff(S: Statements): Point[] {
  const pbt = line(S, "pl", "profit_before_tax"), unit = toMillion(S.unit);
  return S.periods.map((p, i) => {
    const xs = (S.special ?? []).filter((x) => x.periods.includes(p.key)), sum = xs.reduce((n, x) => n + (x.gain ? 1 : -1) * Math.abs(inMillion(x.amount) ?? 0), 0);
    return { period: p.key, printed: false, value: !xs.length || !sum || !pbt[i] ? null : round((sum / Math.abs(pbt[i]! * unit)) * 100),
      refs: [...xs.flatMap((x) => { const c = (x.said as WithC).c; return c === undefined ? [] : [{ c }]; }), ...refs(S, "pl", "profit_before_tax", i)] };
  });
}

export function flags(raw: Partial<Raw>): Flag[] {
  const S = raw.statements, out: Flag[] = [];
  if (S) {
    const y = latestYear(S), h = latestPart(S), last = h >= 0 ? h : y, R = ratios(S);
    const money = (part: "pl" | "cf", key: string): Point[] =>
      line(S, part, key).map((value, i) => ({ period: S.periods[i].key, value, refs: refs(S, part, key, i), printed: true }));
    const sign = (v: Point[]): Level =>
      v[last]?.value == null && v[y]?.value == null ? "unknown" : (v[y]?.value ?? 0) < 0 ? "high" : (v[last]?.value ?? 0) < 0 ? "watch" : "clear";
    const np = money("pl", "profit"), op = money("cf", "operating");
    out.push({ key: "loss", level: sign(np), points: np, unit: "money" });
    out.push({ key: "cash", level: sign(op), points: op, unit: "money" });
    const eq = line(S, "bs", "total_equity");
    if (eq.some((x) => x !== null)) out.push({
      key: "equity", unit: "money", level: (eq.at(-1) ?? 0) < 0 ? "high" : "clear",
      points: S.dates.map((d, i) => ({ period: d.key, value: eq[i], refs: refs(S, "bs", "total_equity", i), printed: true })),
    });
    // short of cash when what is at hand does not cover the loans due within a year; the wider test is current assets against current liabilities
    const cv = cover(S), ca = line(S, "bs", "current_assets").at(-1) ?? null, cl = line(S, "bs", "current_liabilities").at(-1) ?? null, due = cv.at(-1)?.value ?? null;
    out.push({ key: "debt", unit: "x", points: cv, level: due !== null && due < 1 ? "high" : ca !== null && cl !== null && ca < cl ? "watch" : due === null && ca === null ? "unknown" : "clear" });
    const gm = R.find((r) => r.key === "gross_margin")?.points ?? [];
    const drop = (i: number) => { const j = i >= 0 ? prior(S, i) : -1; const a = gm[j]?.value, b = gm[i]?.value; return a == null || b == null ? null : round(a - b); };
    const drops = [drop(y), drop(h)].filter((x): x is number => x !== null);
    out.push({ key: "margin", unit: "%", level: over(drops.length ? Math.max(...drops) : null, LIMITS.margin), points: gm });
    // most of a profit from one-off gains is a warning; a loss made larger by them only needs to be read with care
    const once = oneoff(S), big = [once[y]?.value, once[h]?.value].filter((x): x is number => x != null), gain = Math.max(0, ...big);
    out.push({ key: "oneoff", unit: "%", points: once, level: gain >= LIMITS.oneoff.high ? "high" : big.some((x) => Math.abs(x) >= LIMITS.oneoff.watch) ? "watch" : "clear" });
    const rd = R.find((r) => r.key === "receivable_days")?.points ?? [];
    out.push({ key: "receivables", unit: "days", level: season(rd[y]?.value, rd[h]?.value, LIMITS.receivables), points: rd });
    const id = R.find((r) => r.key === "inventory_days")?.points ?? [];
    const more = (i: number, j: number) => { const a = id[i]?.value, b = id[j]?.value; return a == null || !b ? null : a - b < LIMITS.inventories.days ? 0 : round((a / b - 1) * 100); };
    if (id.length) out.push({ key: "inventories", unit: "days", level: season(more(y, prior(S, y)), more(h, y), LIMITS.inventories), points: id });
  }
  if (raw.revenue?.customers.top5.length) out.push(share("customers", raw.revenue.customers));
  if (raw.revenue?.suppliers.top5.length) out.push(share("suppliers", raw.revenue.suppliers));
  const K = raw.risks?.related;
  if (K) {
    const cls = K.items.map((x) => x.exempt ?? null);
    out.push({ key: "related", points: [], unit: "none", level: !K.continuing ? "clear" : cls.includes("none") ? "high" : cls.length && cls.every((x) => x === "full") ? "clear" : "watch" });
  }
  const rank: Record<Level, number> = { high: 0, watch: 1, unknown: 2, clear: 3 };
  return out.map((f, i) => [f, i] as const).sort((x, y) => rank[x[0].level] - rank[y[0].level] || x[1] - y[1]).map(([f]) => f);
}
