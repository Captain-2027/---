/** "(206,885)" -> -206885, "18.7%" -> 18.7, "–" or null -> null. Text around a figure ("US$17 million") is ignored. */
export function num(v: string | null | undefined): number | null {
  if (v == null) return null;
  const t = v.trim();
  if (!t || /^[-–—]+$/.test(t) || /^(n\/?a|n\.?m\.?|nm)$/i.test(t)) return null;
  const m = t.replace(/\s/g, "").match(/(\()?(-|−|–)?\s*(?:[A-Z]{2,3}\$?|\$)?(\d[\d,]*(?:\.\d+)?|\.\d+)/i);
  if (!m) return null;
  const n = Number(m[3].replace(/,/g, ""));
  return m[1] || m[2] ? -n : n;
}

/** Multiplier of a printed unit, to millions. */
export function toMillion(unit: string): number {
  const u = unit.toLowerCase();
  if (/million|mn/.test(u)) return 1;
  if (/'000|’000|thousand|000/.test(u)) return 1e-3;
  if (/billion|bn/.test(u)) return 1e3;
  return 1e-6;
}

/** An amount in millions, whatever way it is printed: "US$29.0 million", "HK$1.2 billion", "US$9,500,000", or a bare "30.0" under a heading in millions. */
export function inMillion(v: string | null | undefined): number | null {
  const n = num(v);
  return n === null ? null : /billion|\bbn\b/i.test(v!) ? n * 1000 : /million|\bmn\b/i.test(v!) || Math.abs(n) < 1e5 ? n : n / 1e6;
}
