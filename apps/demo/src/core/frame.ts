import type { Page } from "./types.ts";
import { linesOf } from "./layout.ts";

/** Where the text stands on a page, as fractions: its left and right edge, and the heights between two printed lines, where a view may start without cutting one. */
export type Frame = { x0: number; x1: number; cuts: number[] };

const r = (n: number) => Math.round(n * 1000) / 1000;
export function frame(p: Page): Frame {
  const ink = p.items.filter((i) => i.s.trim() && i.x >= 0 && i.x + i.w <= p.w * 1.01 && i.w > 0);
  if (!ink.length) return { x0: 0.12, x1: 0.88, cuts: [] };
  const lines = [...linesOf(p)].filter((l) => l.text.trim()).sort((a, b) => a.y - b.y);
  const cuts: number[] = [];
  let bottom = 0;
  for (const l of lines) {
    if (l.y - bottom > 1) cuts.push(r((l.y + bottom) / 2 / p.h));
    bottom = Math.max(bottom, l.y + l.h);
  }
  return { x0: r(Math.min(...ink.map((i) => i.x)) / p.w), x1: r(Math.min(1, Math.max(...ink.map((i) => i.x + i.w)) / p.w)), cuts };
}
