import type { Item, Line, Page } from "./types.ts";

type RawItem = { str: string; width: number; height: number; transform: number[] };

/** Turn pdf.js text items into top-left based items. `vt` is the page viewport transform at scale 1. */
export function toItems(raw: RawItem[], vt: number[]): Item[] {
  const out: Item[] = [];
  for (const r of raw) {
    // fonts without a character map give control codes, most of them for the dots that lead to a figure
    const str = r.str?.replace(/[\u0000-\u001f\u007f-\u009f\ufffd]+/g, " ") ?? "";
    if (!str.trim()) continue;
    const [a, b, c, d, e, f] = r.transform;
    const x = vt[0] * e + vt[2] * f + vt[4];
    const y = vt[1] * e + vt[3] * f + vt[5];
    // text direction after the viewport transform; anything not horizontal is laid out as vertical text
    const ux = vt[0] * a + vt[2] * b, uy = vt[1] * a + vt[3] * b;
    const size = Math.hypot(vt[0] * c + vt[2] * d, vt[1] * c + vt[3] * d) || Math.abs(r.height) || 8;
    if (Math.abs(uy) > Math.abs(ux)) {
      const up = uy < 0;
      out.push({ s: str, x: x - (up ? size : 0), y: up ? y - r.width : y, w: size, h: r.width });
    } else {
      out.push({ s: str, x, y: y - size * 0.82, w: r.width, h: size });
    }
  }
  return out;
}

/** How far a page has to be turned clockwise so that most of its text reads from left to right. */
export function turnOf(raw: RawItem[], vt: number[]): 0 | 90 | 270 {
  let flat = 0, up = 0, down = 0;
  for (const r of raw) {
    const n = r.str?.trim().length ?? 0, [a, b] = r.transform, ux = vt[0] * a + vt[2] * b, uy = vt[1] * a + vt[3] * b;
    if (Math.abs(uy) <= Math.abs(ux)) flat += n; else if (uy < 0) up += n; else down += n;
  }
  // a few words beside a chart do not make a sideways page
  return Math.max(up, down) <= Math.max(150, flat) ? 0 : up >= down ? 90 : 270;
}

/** Group items into reading lines, top to bottom, left to right. */
export function toLines(items: Item[]): Line[] {
  const flat = items.filter((i) => i.w >= i.h * 0.2 || i.s.length <= 2);
  const sorted = [...flat].sort((p, q) => p.y + p.h / 2 - (q.y + q.h / 2) || p.x - q.x);
  const lines: Line[] = [];
  for (const it of sorted) {
    const mid = it.y + it.h / 2;
    const last = lines[lines.length - 1];
    // superscripts and slightly shifted cells still belong to the line they overlap
    const hit = last && Math.abs(mid - (last.y + last.h / 2)) < Math.max(2.2, Math.min(last.h, it.h) * 0.45) ? last : null;
    if (hit) hit.items.push(it);
    else lines.push({ items: [it], y: it.y, h: it.h, text: "" });
  }
  for (const l of lines) {
    l.items.sort((p, q) => p.x - q.x);
    l.text = joinLine(l.items);
  }
  return lines;
}

const kept = new WeakMap<Page, Line[]>();
/** The lines of a page, worked out once. */
export function linesOf(p: Page): Line[] {
  let l = kept.get(p);
  if (!l) kept.set(p, (l = toLines(p.items)));
  return l;
}

/** Plain text of a line: a space only where the page shows a gap. */
export function joinLine(items: Item[]): string {
  let s = "", end = -1;
  for (const it of items) {
    const gap = end < 0 ? 0 : it.x - end;
    if (s && gap > Math.max(1, it.h * 0.14) && !s.endsWith(" ") && !it.s.startsWith(" ")) s += " ";
    s += it.s;
    end = it.x + it.w;
  }
  return s.replace(/\s+/g, " ").trim();
}

/**
 * The text of a page column by column, so that the cells of a table are not read across: a name in the left cell and
 * the Chinese in the right one do not belong together. Ordinary paragraphs come out as they are, one to a line.
 */
export function flows(lines: Line[]): string[] {
  type Part = { x0: number; x1: number; items: Item[] };
  type Col = { x0: number; x1: number; end: number; text: string };
  const out: Col[] = [];
  let open: Col[] = [];
  const foot = (s: Part) => Math.max(...s.items.map((i) => i.y + i.h));
  const start = (s: Part) => { const c = { x0: s.x0, x1: s.x1, end: foot(s), text: joinLine(s.items) }; out.push(c); open.push(c); };
  for (const l of lines) {
    const parts: Part[] = [];
    for (const it of l.items) {
      const s = parts.at(-1);
      if (s && it.x - s.x1 < Math.max(6, it.h * 0.9)) { s.items.push(it); s.x1 = Math.max(s.x1, it.x + it.w); }
      else parts.push({ x0: it.x, x1: it.x + it.w, items: [it] });
    }
    const over = (s: Part, c: Col) => Math.max(0, Math.min(s.x1, c.x1) - Math.max(s.x0, c.x0));
    const home: (Col | null)[] = [];
    for (let i = 0; i < parts.length; i++) {
      const s = parts[i], hit = open.filter((c) => over(s, c) > 0.4 * Math.min(s.x1 - s.x0, c.x1 - c.x0));
      // words of a justified line stand far apart: without a column of its own a part belongs to its left neighbour
      if (i && !hit.length && s.x0 - parts[i - 1].x1 < l.h * 2) { parts[i - 1].items.push(...s.items); parts[i - 1].x1 = s.x1; parts.splice(i--, 1); continue; }
      // a line that runs across several columns ends them
      if (hit.length > 1) open = open.filter((c) => !hit.includes(c));
      home.push(hit.length === 1 ? hit[0] : null);
    }
    // a wide gap inside one column: a table begins here
    for (const c of new Set(home)) if (c) {
      const own = parts.filter((_, i) => home[i] === c), gaps = own.slice(1).map((s, i) => s.x0 - own[i].x1), wide = Math.max(...gaps);
      // a justified line has the same gap between all its words and ends at the edge of the column
      const even = gaps.length > 1 && wide < l.h * 5 && Math.min(...gaps) > wide * 0.6 && Math.abs(own.at(-1)!.x1 - c.x1) < 4;
      if (wide > l.h * 2.5 && !even) { open = open.filter((o) => o !== c); home.forEach((h, i) => { if (h === c) home[i] = null; }); }
    }
    parts.forEach((s, i) => {
      const c = home[i];
      if (!c) return start(s);
      const it = s.items[0];
      c.text += (it.y - c.end > it.h * 0.75 ? "\n" : " ") + joinLine(s.items);
      c.x0 = Math.min(c.x0, s.x0); c.x1 = Math.max(c.x1, s.x1); c.end = Math.max(c.end, foot(s));
    });
  }
  return out.map((c) => c.text.replace(/[^\S\n]+/g, " "));
}

const LEADER = /(?:\s?[.·…]\s?){4,}/g;

/** Text that keeps columns apart, for the model to read tables. Dot leaders are dropped. */
export function layoutText(items: Item[], width: number): string {
  const lines = toLines(items);
  const unit = width / 125; // about 125 characters across the page
  const out: string[] = [];
  let prevBottom = -1;
  for (const l of lines) {
    let s = "";
    let end = -1;
    for (const it of l.items) {
      const str = it.s.replace(LEADER, " ");
      if (!str.trim()) { end = it.x + it.w; continue; }
      const gap = end < 0 ? it.x : it.x - end;
      if (end < 0) s = " ".repeat(Math.max(0, Math.min(24, Math.round((it.x - width * 0.1) / unit))));
      else if (gap > it.h * 1.1) s = s.trimEnd() + " ".repeat(Math.max(3, Math.min(40, Math.round(it.x / unit) - s.trimEnd().length)));
      else if (gap > Math.max(1, it.h * 0.14) && !s.endsWith(" ") && !str.startsWith(" ")) s += " ";
      s += str;
      end = it.x + it.w;
    }
    if (prevBottom >= 0 && l.y - prevBottom > l.h * 1.1) out.push("");
    out.push(s.trimEnd());
    prevBottom = l.y + l.h;
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n");
}

/** Page number printed at the foot (or head) of the page: "– 131 –", "I-5", "iv". */
export function printedLabel(items: Item[], pageHeight: number): string | null {
  const lines = toLines(items);
  const near = [...lines.slice(-3).reverse(), ...lines.slice(0, 2)].filter((l) => l.y > pageHeight * 0.85 || l.y < pageHeight * 0.12);
  for (const l of near) {
    const m = l.text.match(/^[–—-]?\s*([IVX]+[A-Z]?\s?[-–]\s?\d+|\d{1,4}|[ivxl]{1,6})\s*[–—-]?$/);
    if (m) return m[1].replace(/\s/g, "").replace("–", "-");
  }
  return null;
}
