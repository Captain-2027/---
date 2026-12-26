import type { Raw, Statements } from "./schema.ts";
import { num } from "./num.ts";

/**
 * Ratios and warning signs. Everything here is arithmetic on printed figures; the model is not involved.
 * The thresholds are working values and still need a finance review (see docs/03-demo).
 */
export type Series = (number | null)[];
export type Ratio = { key: "growth" | "gross_margin" | "net_margin" | "roe" | "liabilities" | "receivable_days"; unit: "%" | "days"; values: Series };

export function line(S: Statements | undefined, part: "pl" | "bs" | "cf", key: string): Series {
  const r = S?.[part].find((x) => x.key === key);
  const n = part === "bs" ? S?.dates.length : S?.periods.length;
  return Array.from({ length: n ?? 0 }, (_, i) => num(r?.values[i]));
}

/** The same period one year earlier: FY against FY, a part year against the part year of equal length. */
export function prior(S: Statements, i: number): number {
  const p = S.periods[i];
  const y = Number(p.end.slice(0, 4)) - 1;
  return S.periods.findIndex((q) => q.months === p.months && Number(q.end.slice(0, 4)) === y);
}
export const latestYear = (S: Statements) => S.periods.reduce((b, p, i) => (p.months === 12 ? i : b), -1);
export const latestPart = (S: Statements) => S.periods.reduce((b, p, i) => (p.months < 12 && p.end > (S.periods[latestYear(S)]?.end ?? "") ? i : b), -1);

const round = (x: number, d = 1) => Math.round(x * 10 ** d) / 10 ** d;
const pct = (a: number | null, b: number | null): number | null => (a === null || b === null || b === 0 ? null : (a / b) * 100);

/** Balance sheet column for the end of a period, and for the day before it began. */
const dateOf = (S: Statements, i: number) => S.dates.findIndex((d) => d.end === S.periods[i].end);
const openOf = (S: Statements, i: number) => {
  const p = S.periods[i], y = Number(p.end.slice(0, 4));
  const start = p.months === 12 ? `${y - 1}${p.end.slice(4)}` : null;
  return S.dates.findIndex((d) => (start ? d.end === start : d.end < p.end && d.end.slice(0, 4) === String(y - 1)));
};

export function totalLiabilities(S: Statements): Series {
  const t = line(S, "bs", "total_liabilities"), c = line(S, "bs", "current_liabilities"), n = line(S, "bs", "noncurrent_liabilities");
  return t.map((v, i) => v ?? (c[i] !== null && n[i] !== null ? c[i]! + n[i]! : c[i] !== null && !S.bs.some((x) => x.key === "noncurrent_liabilities") ? c[i] : null));
}
export function totalAssets(S: Statements): Series {
  const t = line(S, "bs", "total_assets"), c = line(S, "bs", "current_assets"), n = line(S, "bs", "noncurrent_assets");
  return t.map((v, i) => v ?? (c[i] !== null && n[i] !== null ? c[i]! + n[i]! : null));
}

export function ratios(S: Statements): Ratio[] {
  const rev = line(S, "pl", "revenue"), gp = line(S, "pl", "gross_profit"), np = line(S, "pl", "profit");
  const eq = line(S, "bs", "total_equity"), rec = line(S, "bs", "receivables"), ta = totalAssets(S), tl = totalLiabilities(S);
  const each = (f: (i: number) => number | null, d = 1) => S.periods.map((_, i) => { const v = f(i); return v === null || !Number.isFinite(v) ? null : round(v, d); });
  return [
    { key: "growth", unit: "%", values: each((i) => { const j = prior(S, i); return j < 0 || rev[i] === null || !rev[j] ? null : (rev[i]! / rev[j]! - 1) * 100; }) },
    { key: "gross_margin", unit: "%", values: each((i) => pct(gp[i], rev[i])) },
    { key: "net_margin", unit: "%", values: each((i) => pct(np[i], rev[i])) },
    // profit over the average of opening and closing equity; not annualised, so part years stay empty
    { key: "roe", unit: "%", values: each((i) => {
      if (S.periods[i].months !== 12) return null;
      const a = eq[dateOf(S, i)] ?? null, b = eq[openOf(S, i)] ?? null;
      return a === null || b === null || a <= 0 || b <= 0 ? null : pct(np[i], (a + b) / 2);
    }) },
    { key: "liabilities", unit: "%", values: each((i) => { const d = dateOf(S, i); return d < 0 ? null : pct(tl[d], ta[d]); }) },
    { key: "receivable_days", unit: "days", values: each((i) => {
      const d = dateOf(S, i), o = openOf(S, i), a = rec[d] ?? null;
      if (d < 0 || a === null || !rev[i]) return null;
      const avg = o >= 0 && rec[o] !== null ? (a + rec[o]!) / 2 : a;
      return (avg / rev[i]!) * S.periods[i].months * (365 / 12);
    }, 0) },
  ];
}

export type FlagKey = "loss" | "cash" | "margin" | "receivables" | "customers" | "related";
export type Level = "high" | "watch" | "clear" | "unknown";
export type Flag = {
  key: FlagKey; level: Level;
  /** Figures to show, oldest first, with their period keys. */
  series: { period: string; value: number | null; cite?: number; cell?: number }[];
  unit: "%" | "days" | "money" | "none";
};

/** Limits used by the checks. Shown in the interface next to each check. */
export const LIMITS = {
  margin: { watch: 2, high: 5 },          // points of gross margin lost against the year before
  receivables: { watch: 90, high: 150 },  // days
  customers: { watch: 30, high: 50, single: 30 }, // % of revenue: five largest, five largest, largest
};

type WithC = { c?: number };
export function flags(raw: Partial<Raw>): Flag[] {
  const S = raw.statements, out: Flag[] = [];
  const cite = (part: "pl" | "bs" | "cf", key: string) => (S?.[part].find((x) => x.key === key) as WithC | undefined)?.c;
  const wrap = (v: Series, part: "pl" | "cf", key: string) => v.map((value, i) => ({ period: S!.periods[i].key, value, cite: cite(part, key), cell: i }));
  if (S) {
    const y = latestYear(S), h = latestPart(S), last = h >= 0 ? h : y;
    const np = line(S, "pl", "profit"), op = line(S, "cf", "operating");
    const R = ratios(S), gm = R.find((r) => r.key === "gross_margin")!.values, rd = R.find((r) => r.key === "receivable_days")!.values;
    const sign = (v: Series): Level =>
      v[last] === null && v[y] === null ? "unknown" : (v[y] ?? 0) < 0 ? "high" : (v[last] ?? 0) < 0 ? "watch" : "clear";
    out.push({ key: "loss", level: sign(np), series: wrap(np, "pl", "profit"), unit: "money" });
    out.push({ key: "cash", level: sign(op), series: wrap(op, "cf", "operating"), unit: "money" });
    const drop = (i: number) => { const j = i >= 0 ? prior(S, i) : -1; return j < 0 || gm[i] === null || gm[j] === null ? null : gm[j]! - gm[i]!; };
    const drops = [drop(y), drop(h)].filter((x): x is number => x !== null);
    const worst = drops.length ? Math.max(...drops) : null;
    out.push({
      key: "margin", unit: "%", level: worst === null ? "unknown" : worst >= LIMITS.margin.high ? "high" : worst >= LIMITS.margin.watch ? "watch" : "clear",
      series: gm.map((value, i) => ({ period: S.periods[i].key, value, cite: cite("pl", "gross_profit"), cell: i })),
    });
    const days = rd[last] ?? rd[y];
    out.push({
      key: "receivables", unit: "days", level: days === null || days === undefined ? "unknown" : days >= LIMITS.receivables.high ? "high" : days >= LIMITS.receivables.watch ? "watch" : "clear",
      series: rd.map((value, i) => ({ period: S.periods[i].key, value, cite: cite("bs", "receivables"), cell: S.dates.findIndex((d) => d.end === S.periods[i].end) })),
    });
  }
  const C = raw.revenue?.customers;
  if (C) {
    const v5 = C.top5.at(-1), v1 = C.top1.at(-1), a = num(v5?.pct), b = num(v1?.pct);
    out.push({
      key: "customers", unit: "%",
      level: a === null && b === null ? "unknown" : (a ?? 0) >= LIMITS.customers.high || (b ?? 0) >= LIMITS.customers.single ? "high" : (a ?? 0) >= LIMITS.customers.watch ? "watch" : "clear",
      series: C.top5.map((x) => ({ period: x.period, value: num(x.pct), cite: (x as WithC).c })),
    });
  }
  const K = raw.risks?.related;
  if (K) out.push({ key: "related", level: K.continuing ? "watch" : "clear", series: [], unit: "none" });
  const rank: Record<Level, number> = { high: 0, watch: 1, unknown: 2, clear: 3 };
  return out.map((f, i) => [f, i] as const).sort((x, y) => rank[x[0].level] - rank[y[0].level] || x[1] - y[1]).map(([f]) => f);
}
