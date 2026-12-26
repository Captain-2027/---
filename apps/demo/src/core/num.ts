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
