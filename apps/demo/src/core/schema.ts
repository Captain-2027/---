import type { TaskKey } from "./select.ts";

/**
 * What the model returns for each task. One definition, three uses: the prompt shows it, the page checks replies
 * against it, and the future API can pass it as a structured output.
 *
 * Two kinds of evidence:
 *  - a statement carries `p` (physical page) and `q` (words copied from that page), and a second pair if one place is not enough;
 *  - a table row carries `p`, the row label as printed, and the values as printed. Code finds the row on the page.
 */

export type Loc = { zh?: string; en?: string };
/** `p2` and `q2`: a second place, when one passage does not hold every fact of the item. */
export type Proof = { p: number; q: string; p2?: number | null; q2?: string | null };
export type Said = Loc & Proof;
export type Row = { row: string; p: number; values: (string | null)[] };

export type Profile = {
  name_en: string;
  /** The kind of company in a few words: 手机厂商 / phone maker. A label for `what`, which carries the proof. */
  kind?: Loc | null;
  what: Said;
  /** What makes this more than a plain first listing: shares already traded elsewhere, a chapter for special companies, a spin-off. */
  status?: Said[];
  model: Said;
  products: ({ name: Loc; what: Loc } & Proof)[];
  edge: Said[];
  offer: { key: OfferKey; value: string; p: number; q: string }[];
  business_since?: string | null;
};

export type OfferKey = "price" | "market_cap" | "shares" | "hk_shares" | "net_proceeds" | "sponsor" | "listing_date" | "price_date" | "apply_until";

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
  /** Items that make a profit hard to compare: a disposal gain, revaluation of redeemable shares. `periods`: every column the amount falls in. */
  special?: { periods: string[]; amount: string; gain: boolean; said: Said }[];
  /** The adjusted (non-IFRS) profit or loss, when the company discloses one. */
  adjusted?: (Row & { periods: string[] }) | null;
};

/** Classes of the Listing Rules for connected transactions: "none" needs the approval of independent shareholders or a waiver of it. */
export type Exempt = "full" | "partial" | "none";
export type Risks = {
  top: ({ title: Loc; why: Loc; kind: string } & Proof)[];
  /** The reason the filing gives for a weak spot that our checks look at. */
  because?: ({ key: string } & Said)[];
  related: { continuing: boolean; items: (Said & { exempt?: Exempt | null })[] };
  recent: Said[];
};

export type Market = {
  size: Said | null;
  ranking: {
    /** What is ranked, and where: 手机 / 新兴市场. */
    product: Loc; region: Loc; measure: Loc; year: string; p: number;
    /** Only when the table ranks by an amount and prints no share: the unit of `value` ("RMB billion"), null for a plain count. */
    unit?: string | null;
    rows: { rank: string; name: string; self: boolean; share: string | null; value?: string | null; who: Loc | null }[];
  }[];
  rivals: ({ name: string; what: Loc } & Proof)[];
};

export type Investor = {
  short: string; name: string; group: string | null;
  amount: string; currency: string; hkd_million: string | null; shares: string | null; pct_offer: string | null;
  p: number; who: Loc; who_p: number; who_q: string; who_p2?: number | null; who_q2?: string | null;
  /** They, or someone close to them, already hold shares of the company. */
  holder?: boolean;
  zh?: string;
};
export type Deal = {
  net: Said | null;
  uses: ({ what: Loc; pct: string | null; amount: string | null } & Proof)[];
  control: Said | null;
  /** `zh` is added by code when the filing prints the Chinese name. Two stakes and who they are: up to three places. */
  holders: ({ name: string; zh?: string; role: Loc; before: string | null; after: string | null; p3?: number | null; q3?: string | null } & Proof)[];
  /** What the last investors before the offering paid, against the offer price, and how long they are locked in. */
  preipo?: Said | null;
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
/** An item with its proof. `optional` lists the fields that may be missing. */
const cited = (props: S, ...optional: string[]): S =>
  obj({ ...props, p: int, q: str, p2: { type: ["integer", "null"] }, q2: strn }, [...Object.keys(props).filter((k) => !optional.includes(k)), "p", "q"]);
const said: S = cited({ zh: str, en: str }, "zh", "en");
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
export const BS_KEYS = ["cash", "investments", "receivables", "inventories", "current_assets", "noncurrent_assets", "total_assets", "borrowings_current", "borrowings_noncurrent", "current_liabilities", "noncurrent_liabilities", "total_liabilities", "total_equity"];
export const CF_KEYS = ["operating", "investing", "financing", "capex", "cash_end"];
export const RISK_KINDS = ["competition", "customers", "suppliers", "demand", "price", "margin", "loss", "cash", "technology", "regulation", "trade", "legal", "governance", "currency", "other"];
export const OFFER_KEYS: OfferKey[] = ["price", "market_cap", "shares", "hk_shares", "net_proceeds", "sponsor", "listing_date", "price_date", "apply_until"];
/** The checks for which the filing may give a reason. */
export const BECAUSE_KEYS = ["loss", "cash", "equity", "debt", "margin", "receivables", "inventories", "customers", "suppliers"];

const keyed = (keys: string[]): S => arr(obj({ key: { type: "string", enum: keys }, ...row }));

export const SCHEMA: Record<TaskKey, S> = {
  profile: obj({
    name_en: str, kind: orNull(loc),
    what: said, status: arr(said, 3), model: said,
    products: arr(cited({ name: loc, what: loc }), 6),
    edge: arr(said, 4),
    offer: arr(obj({ key: { type: "string", enum: OFFER_KEYS }, value: str, p: int, q: str }), 9),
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
    special: arr(obj({ periods: arr(str), amount: str, gain: { type: "boolean" }, said }), 3),
    adjusted: orNull(obj({ ...row, periods: arr(str) })),
  }, ["unit", "currency", "periods", "dates", "pl", "bs", "cf", "ratios"]),
  risks: obj({
    top: arr(cited({ title: loc, why: loc, kind: { type: "string", enum: RISK_KINDS } }), 6),
    because: arr(cited({ key: { type: "string", enum: BECAUSE_KEYS }, zh: str, en: str }, "zh", "en"), 6),
    related: obj({ continuing: { type: "boolean" }, items: arr(cited({ zh: str, en: str, exempt: { anyOf: [{ type: "string", enum: ["full", "partial", "none"] }, { type: "null" }] } }, "zh", "en", "exempt"), 4) }),
    recent: arr(said, 3),
  }, ["top", "related", "recent"]),
  market: obj({
    size: orNull(said),
    ranking: arr(obj({
      product: loc, region: loc, measure: loc, year: str, p: int, unit: strn,
      rows: arr(obj({ rank: str, name: str, self: { type: "boolean" }, share: strn, value: strn, who: orNull(loc) }, ["rank", "name", "self", "share", "who"]), 10),
    }, ["product", "region", "measure", "year", "p", "rows"]), 4),
    rivals: arr(cited({ name: str, what: loc }), 8),
  }),
  deal: obj({
    net: orNull(said),
    uses: arr(cited({ what: loc, pct: strn, amount: strn }), 8),
    control: orNull(said),
    holders: arr(cited({ name: str, role: loc, before: strn, after: strn, p3: { type: ["integer", "null"] }, q3: strn }, "p3", "q3"), 8),
    investors: arr(obj({
      short: str, name: str, group: strn, amount: str, currency: str, hkd_million: strn, shares: strn, pct_offer: strn,
      p: int, who: loc, who_p: int, who_q: str, who_p2: { type: ["integer", "null"] }, who_q2: strn, holder: { type: "boolean" },
    }, ["short", "name", "group", "amount", "currency", "hkd_million", "shares", "pct_offer", "p", "who", "who_p", "who_q"])),
    preipo: orNull(said),
    basis: orNull(loc),
    total: orNull(obj({ amount: str, currency: str, p: int, q: str })),
  }, ["net", "uses", "control", "holders", "investors", "basis", "total"]),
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
