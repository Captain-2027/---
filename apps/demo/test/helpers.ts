import type { Page } from "../src/core/types.ts";

/** A page made of printed lines. Two or more spaces in a line start a new table cell. */
export function page(n: number, ...lines: string[]): Page {
  const items = lines.flatMap((line, i) => {
    let x = 50;
    return line.split(/( {2,})/).flatMap((s) => {
      const at = x, w = s.length * 5;
      x += /^ +$/.test(s) ? Math.max(w, 60) : w;
      return s.trim() ? [{ s, x: at, y: 60 + i * 14, w, h: 10 }] : [];
    });
  });
  return { n, label: String(n), w: 900, h: 1200, items };
}
export const text = (p: (string | { t: string })[]) => p.map((s) => (typeof s === "string" ? s : s.t)).join("").replace(/[|¦]/g, "").replace(/\s+/g, " ").trim();
