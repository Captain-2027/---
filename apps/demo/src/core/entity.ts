/**
 * Investor identity. One legal entity has one ID in every filing.
 * Names count as the same only when the full legal name matches after spelling is evened out
 * ("Co., Ltd." = "Company Limited"), or when both filings print the same Chinese legal name. Mainland companies have no
 * official English name, so its wording differs from filing to filing. Anything weaker, such as a shared brand name,
 * is a suggestion for the user to settle.
 */
const FORMS: [RegExp, string][] = [
  [/\bcompany\b/g, "co"], [/\blimited\b/g, "ltd"], [/\bincorporated\b/g, "inc"], [/\bcorporation\b/g, "corp"],
  [/\bprivate\b/g, "pte"], [/\bl\.? ?p\.?(?=\s|$)/g, "lp"], [/\blimited partnership\b/g, "lp"], [/\bhk\b/g, "hong kong"],
];

/** The key two names must share to be the same entity. */
export function entityKey(name: string): string {
  let n = name.normalize("NFKC").toLowerCase().replace(/[’‘]/g, "'").replace(/^(mr|ms|mrs|dr|prof)\.? /, "");
  n = n.replace(/\(limited partnership\)|\(l\.?p\.?\)/g, " lp ").replace(/&/g, " and ");
  for (const [re, to] of FORMS) n = n.replace(re, to);
  return n.replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\b(co) (ltd)\b/g, "$1 $2").replace(/\s+/g, " ").trim();
}

/** A Chinese name counts only when it is a full legal name: 易方达基金管理有限公司, not 易方达. */
const zhKey = (s: string): string | null => {
  const t = s.replace(/[\s·•]/g, "").replace(/（/g, "(").replace(/）/g, ")");
  return /(公司|企业|中心|合伙|基金|\(有限合伙\))$/.test(t) && [...t].length >= 7 ? t : null;
};

const COMMON = new Set("the hong kong china chinese global international capital asset investment investments management fund first new mr ms dr golden great united pacific asia bank beijing shanghai shenzhen guangdong hefei suzhou taiwan singapore mount peak sky sun strong happy".split(" "));

/** The word a group trades under: "E Fund", "CPE", "Orient". Null when the name starts with a common word. */
export function brand(name: string): string | null {
  const w = entityKey(name).split(" ");
  const first = w[0].length < 3 && w[1] ? `${w[0]} ${w[1]}` : w[0];
  return COMMON.has(first) || first.length < 3 ? null : first;
}

export type Seen = { code: string; amount: string; hkd: string | null; pct: string | null; p: number };
export type Investor = { id: string; name: string; zh?: string | null; also: string[]; group: string | null; seen: Seen[] };

export type Match = { same: Investor | null; maybe: Investor[] };

/** Look an investor up in the index: the same entity, and others that may belong to the same group. */
export function match(name: string, group: string | null, index: Investor[], zh: string | null = null): Match {
  const k = entityKey(name);
  const same = index.find((x) => entityKey(x.name) === k || x.also.some((a) => entityKey(a) === k))
    ?? index.find((x) => zh && x.zh && zhKey(zh) !== null && zhKey(zh) === zhKey(x.zh)) ?? null;
  const b = brand(name), g = group ? entityKey(group) : null;
  const maybe = index.filter((x) => x !== same && ((b && brand(x.name) === b) || (g && x.group && entityKey(x.group) === g)));
  return { same, maybe };
}

export const nextId = (index: { id: string }[]) =>
  `INV-${String(1 + index.reduce((m, x) => Math.max(m, +x.id.slice(4) || 0), 0)).padStart(4, "0")}`;
