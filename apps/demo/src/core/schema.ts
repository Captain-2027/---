import type { TaskKey } from "./select.ts";

/**
 * What the model returns for each task. One definition, three uses: the prompt shows it, the page checks replies
 * against it, and the future API can pass it as a structured output.
 *
 * Two kinds of evidence:
 *  - a statement carries `p` (physical page) and `q` (words copied from that page);
 *  - a table row carries `p`, the row label as printed, and the values as printed. Code finds the row on the page.
 */

export type Loc = { zh?: string; en?: string };
export type Said = Loc & { p: number; q: string };
export type Row = { row: string; p: number; values: (string | null)[] };

export type Profile = {
  name_en: string;
  /** The kind of company in a few words: 手机厂商 / phone maker. A label for `what`, which carries the proof. */
  kind?: Loc | null;
  what: Said;
  model: Said;
  products: { name: Loc; what: Loc; p: number; q: string }[];
  edge: Said[];
  offer: { key: "price" | "shares" | "net_proceeds" | "listing_date" | "price_date" | "apply_until"; value: string; p: number; q: string }[];
  business_since?: string | null;
};

export type Split = { p: number; rows: (Row & { name: Loc; pct: (string | null)[]; sub?: boolean })[]; total: Row };
export type Share = { period: string; pct: string; p: number; q: string };
export type Revenue = {
  unit: string; currency: string; periods: string[];
  by_product: Split | null; by_region: Split | null;
  customers: { top1: Share[]; top5: Share[]; who: Said | null };
  suppliers: { top1: Share[]; top5: Share[]; who: Said | null };
};

export type Period = { key: string; end: string; months: number; audited: boolean };
export type Keyed = Row & { key: string };
export type Statements = {
  unit: string; currency: string;
  periods: Period[];         // columns of the income and cash flow statements
  dates: { key: string; end: string }[]; // columns of the balance sheet
  pl: Keyed[]; bs: Keyed[]; cf: Keyed[];
  ratios: { key: string; row: string; p: number; periods: string[]; values: (string | null)[]; how: Loc | null }[];
  /** Items that make the latest full year hard to compare: a disposal gain, revaluation of redeemable shares. */
  special?: { period: string; amount: string; said: Said }[];
  /** The adjusted (non-IFRS) profit or loss, when the company discloses one. */
  adjusted?: (Row & { periods: string[] }) | null;
};

export type Risks = {
  top: { title: Loc; why: Loc; kind: string; p: number; q: string }[];
  related: { continuing: boolean; items: Said[] };
  recent: Said[];
};

export type Market = {
  size: Said | null;
  ranking: {
    title: Loc; measure: Loc; year: string; p: number;
    rows: { rank: string; name: string; self: boolean; share: string | null; who: Loc | null }[];
  }[];
  rivals: { name: string; what: Loc; p: number; q: string }[];
};

export type Investor = {
  short: string; name: string; group: string | null;
  amount: string; currency: string; hkd_million: string | null; shares: string | null; pct_offer: string | null;
  p: number; who: Loc; who_p: number; who_q: string;
};
export type Deal = {
  net: Said | null;
  uses: { what: Loc; pct: string | null; amount: string | null; p: number; q: string }[];
  control: Said | null;
  holders: { name: string; role: Loc; before: string | null; after: string | null; p: number; q: string }[];
  investors: Investor[];
  basis: Loc | null;
  total: { amount: string; currency: string; p: number; q: string } | null;
};

export type Raw = { profile: Profile; revenue: Revenue; statements: Statements; risks: Risks; market: Market; deal: Deal };

type S = Record<string, any>;
const str: S = { type: "string" };
const strn: S = { type: ["string", "null"] };
const int: S = { type: "integer" };
const obj = (properties: S, required = Object.keys(properties)): S => ({ type: "object", properties, required, additionalProperties: false });
const arr = (items: S, maxItems?: number): S => (maxItems ? { type: "array", items, maxItems } : { type: "array", items });
const orNull = (s: S): S => ({ anyOf: [s, { type: "null" }] });
const loc: S = obj({ zh: str, en: str }, []);
const said: S = obj({ zh: str, en: str, p: int, q: str }, ["p", "q"]);
const vals: S = arr(strn);
const row = { row: str, p: int, values: vals };
const split: S = obj({
  p: int,
  rows: arr(obj({ ...row, name: loc, pct: vals, sub: { type: "boolean" } }, ["row", "p", "values", "name", "pct"]), 12),
  total: obj(row),
});
const share: S = obj({ period: str, pct: str, p: int, q: str });
const trade: S = obj({ top1: arr(share), top5: arr(share), who: orNull(said) });

export const PL_KEYS = ["revenue", "cost", "gross_profit", "rnd", "selling", "admin", "operating_profit", "finance_costs", "profit_before_tax", "tax", "profit", "profit_owners"];
export const BS_KEYS = ["cash", "receivables", "inventories", "current_assets", "noncurrent_assets", "total_assets", "borrowings_current", "borrowings_noncurrent", "current_liabilities", "noncurrent_liabilities", "total_liabilities", "total_equity"];
export const CF_KEYS = ["operating", "investing", "financing", "capex", "cash_end"];
export const RISK_KINDS = ["competition", "customers", "suppliers", "demand", "price", "margin", "loss", "cash", "technology", "regulation", "trade", "legal", "governance", "currency", "other"];

const keyed = (keys: string[]): S => arr(obj({ key: { type: "string", enum: keys }, ...row }));

export const SCHEMA: Record<TaskKey, S> = {
  profile: obj({
    name_en: str, kind: orNull(loc),
    what: said, model: said,
    products: arr(obj({ name: loc, what: loc, p: int, q: str }), 6),
    edge: arr(said, 4),
    offer: arr(obj({ key: { type: "string", enum: ["price", "shares", "net_proceeds", "listing_date", "price_date", "apply_until"] }, value: str, p: int, q: str }), 6),
    business_since: strn,
  }, ["name_en", "what", "model", "products", "edge", "offer"]),
  revenue: obj({
    unit: str, currency: str, periods: arr(str),
    by_product: orNull(split), by_region: orNull(split),
    customers: trade, suppliers: trade,
  }),
  statements: obj({
    unit: str, currency: str,
    periods: arr(obj({ key: str, end: str, months: int, audited: { type: "boolean" } })),
    dates: arr(obj({ key: str, end: str })),
    pl: keyed(PL_KEYS), bs: keyed(BS_KEYS), cf: keyed(CF_KEYS),
    ratios: arr(obj({ key: str, row: str, p: int, periods: arr(str), values: vals, how: orNull(loc) }), 10),
    special: arr(obj({ period: str, amount: str, said }), 2),
    adjusted: orNull(obj({ ...row, periods: arr(str) })),
  }, ["unit", "currency", "periods", "dates", "pl", "bs", "cf", "ratios"]),
  risks: obj({
    top: arr(obj({ title: loc, why: loc, kind: { type: "string", enum: RISK_KINDS }, p: int, q: str }), 6),
    related: obj({ continuing: { type: "boolean" }, items: arr(said, 4) }),
    recent: arr(said, 3),
  }),
  market: obj({
    size: orNull(said),
    ranking: arr(obj({
      title: loc, measure: loc, year: str, p: int,
      rows: arr(obj({ rank: str, name: str, self: { type: "boolean" }, share: strn, who: orNull(loc) }), 10),
    }), 4),
    rivals: arr(obj({ name: str, what: loc, p: int, q: str }), 8),
  }),
  deal: obj({
    net: orNull(said),
    uses: arr(obj({ what: loc, pct: strn, amount: strn, p: int, q: str }), 8),
    control: orNull(said),
    holders: arr(obj({ name: str, role: loc, before: strn, after: strn, p: int, q: str }), 8),
    investors: arr(obj({
      short: str, name: str, group: strn, amount: str, currency: str, hkd_million: strn, shares: strn, pct_offer: strn,
      p: int, who: loc, who_p: int, who_q: str,
    })),
    basis: orNull(loc),
    total: orNull(obj({ amount: str, currency: str, p: int, q: str })),
  }),
};

/** Small JSON Schema check for the subset used above. Returns the first few problems, empty when valid. */
export function problems(v: any, s: S, at = "$", out: string[] = []): string[] {
  if (out.length > 8) return out;
  if (s.anyOf) {
    const tries = s.anyOf.map((x: S) => problems(v, x, at, []));
    if (!tries.some((t: string[]) => !t.length)) out.push(...tries.sort((a: string[], b: string[]) => a.length - b.length)[0]);
    return out;
  }
  const kinds: string[] = Array.isArray(s.type) ? s.type : [s.type];
  const is = v === null ? "null" : Array.isArray(v) ? "array" : Number.isInteger(v) ? "integer" : typeof v;
  if (!kinds.some((k) => k === is || (k === "number" && is === "integer"))) { out.push(`${at}: expected ${kinds.join(" or ")}, got ${is}`); return out; }
  if (s.enum && !s.enum.includes(v)) out.push(`${at}: "${v}" is not allowed`);
  if (is === "object") {
    for (const k of s.required ?? []) if (!(k in v)) out.push(`${at}.${k}: missing`);
    for (const [k, x] of Object.entries(v)) if (s.properties?.[k]) problems(x, s.properties[k], `${at}.${k}`, out);
  }
  if (is === "array") v.forEach((x: any, i: number) => problems(x, s.items, `${at}[${i}]`, out));
  return out;
}

/** Leave out what does not fit the schema: a list item with a wrong field, or an optional field. One bad row must not cost a whole view. */
export function mend(v: any, s: S): any {
  if (s.anyOf) { const fit = s.anyOf.find((x: S) => !problems(v, x).length) ?? s.anyOf.find((x: S) => x.type !== "null"); return v === null ? v : mend(v, fit); }
  if (Array.isArray(v) && s.items) return v.map((x) => mend(x, s.items)).filter((x) => !problems(x, s.items).length).slice(0, s.maxItems ?? Infinity);
  if (v && typeof v === "object" && s.properties) {
    const out: S = {};
    for (const [k, x] of Object.entries(v)) {
      const p = s.properties[k];
      if (!p) continue;
      const m = mend(x, p);
      if (!problems(m, p).length || s.required?.includes(k)) out[k] = m;
    }
    return out;
  }
  return v;
}
