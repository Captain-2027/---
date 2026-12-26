import type { Box, Item, Line, Page } from "./types.ts";
import { linesOf } from "./layout.ts";

/** Letters and digits only, so quotes match across line breaks, hyphenation, ligatures and quote styles. */
const LIG: Record<string, string> = { "ﬁ": "fi", "ﬂ": "fl", "ﬀ": "ff", "ﬃ": "ffi", "ﬄ": "ffl" };
const digit = (c: string | undefined) => !!c && c >= "0" && c <= "9";
export function squash(s: string): string {
  // a full stop counts only inside a number: "3.5" keeps it, "No.3" and "U.S. 57" do not
  return s.normalize("NFKC").replace(/[ﬁﬂﬀﬃﬄ]/g, (c) => LIG[c]).toLowerCase().replace(/\./g, (c, i: number, t: string) => (digit(t[i - 1]) && digit(t[i + 1]) ? c : "")).replace(/[^\p{L}\p{N}%.]/gu, "");
}

type Stream = { text: string; at: { item: Item; from: number; to: number }[] };

/** The page as one run of squashed characters, each knowing which part of which item it came from. */
function stream(lines: Line[]): Stream {
  let text = "";
  const at: Stream["at"] = [];
  for (const l of lines) l.items.forEach((it, n) => {
    const chars = [...it.s];
    // a number may be cut into two items; they then touch
    const touch = (a?: Item, b?: Item) => !!a && !!b && b.x - (a.x + a.w) < b.h * 0.14, L = l.items[n - 1], R = l.items[n + 1];
    chars.forEach((c, i) => {
      const keep = c !== "." || (digit(chars[i + 1] ?? (touch(it, R) ? R.s[0] : "")) && digit(chars[i - 1] ?? (touch(L, it) ? L.s.at(-1) : "")));
      const q = keep ? c.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}%.]/gu, "") : "";
      for (const k of q) { text += k; at.push({ item: it, from: i / chars.length, to: (i + 1) / chars.length }); }
    });
  });
  return { text, at };
}

const cache = new WeakMap<Page, { lines: Line[]; s: Stream; drawn?: Stream }>();
function prep(p: Page) {
  let c = cache.get(p);
  if (!c) { const lines = linesOf(p); cache.set(p, (c = { lines, s: stream(lines) })); }
  return c;
}

const round = (n: number) => Math.round(n * 10000) / 10000;

function boxes(p: Page, at: Stream["at"]): Box[] {
  // merge the characters of each line into one box
  const rows: { x0: number; x1: number; y0: number; y1: number }[] = [];
  for (const a of at) {
    const x0 = a.item.x + a.item.w * a.from, x1 = a.item.x + a.item.w * a.to;
    const y0 = a.item.y, y1 = a.item.y + a.item.h;
    const last = rows[rows.length - 1];
    if (last && Math.abs((last.y0 + last.y1) / 2 - (y0 + y1) / 2) < Math.max(3, (y1 - y0) * 0.5) && x0 >= last.x0 - 2) {
      last.x1 = Math.max(last.x1, x1); last.y0 = Math.min(last.y0, y0); last.y1 = Math.max(last.y1, y1);
    } else rows.push({ x0, x1, y0, y1 });
  }
  return rows.map((r) => [round(r.x0 / p.w), round(r.y0 / p.h), round((r.x1 - r.x0) / p.w), round((r.y1 - r.y0) / p.h)]);
}

export type Hit = { boxes: Box[]; exact: boolean };

/** Find a quote on a page. Null when it is not there: the caller must then treat the item as unproven. */
export function findQuote(p: Page, quote: string): Hit | null {
  const c = prep(p), q = squash(quote);
  if (q.length < 4) return null;
  // read line by line, as the model did; else in the order the file draws the page, which keeps the cells of a table and side-by-side columns whole
  return within(p, c.s, q) ?? within(p, (c.drawn ??= stream([{ items: p.items, y: 0, h: 0, text: "" }])), q);
}
function within(p: Page, s: Stream, q: string): Hit | null {
  const i = s.text.indexOf(q);
  if (i >= 0) return { boxes: boxes(p, s.at.slice(i, i + q.length)), exact: true };
  // allow small differences: anchor on the start and the end of the quote
  const n = Math.min(24, Math.floor(q.length / 2));
  if (n >= 12) {
    const a = s.text.indexOf(q.slice(0, n)), b = s.text.indexOf(q.slice(-n), Math.max(0, a));
    if (a >= 0 && b > a && b + n - a < q.length * 1.25 && b + n - a > q.length * 0.8) return { boxes: boxes(p, s.at.slice(a, b + n)), exact: false };
  }
  return null;
}

/** A printed figure without commas and units, its sign kept: "(206,885)" is -206885. "~23.7%" is 23.7: on the page the mark often stands apart from the figure. */
const figure = (v: string) => {
  const t = v.replace(/[\s,~∼～≈<>≤≥]/g, "").replace(/^[-–—−]$/, "");
  const minus = /^\(.*\)?%?$|^[-–—−]\d/.test(t);
  const n = t.replace(/[()%–—−-]/g, "");
  return n && minus ? "-" + n : n;
};
const isFigure = (v: string) => /^-?\d+(\.\d+)?$/.test(figure(v));

export type RowHit = { row: Box[]; cells: (Box | null)[]; label: "beside" | "heading" | null };

/** The name of a line that adds up others and says no more than that. */
const SUM = /^(sub)?totals?$/;
/** Marks of footnotes that stand in a line of their own, above the words they belong to. */
const NOTE = /^(\s*[(（](\d{1,2}|[a-z]|[ivx]{1,4})[)）]\s*)+$/i;
const words = (t: string): string[] => t.normalize("NFKC").toLowerCase().match(/\p{L}+|\d+/gu) ?? [];
/** Share of the label's words that stand in the given text. */
function covers(label: string[], text: string[]): number {
  if (!label.length) return 0;
  const pool = new Map<string, number>();
  for (const w of text) pool.set(w, (pool.get(w) ?? 0) + 1);
  let hit = 0;
  for (const w of label) { const n = pool.get(w) ?? 0; if (n) { hit++; pool.set(w, n - 1); } }
  return hit / label.length;
}

/**
 * Find a table row by its printed values: the line that carries them in order.
 * `label` says where the row name stands: beside the figures (also wrapped above or below), or only as a heading
 * higher up, as with subtotals that have no name of their own or are just called "Subtotal". The heading is then marked too.
 * Null means the name is not there: do not trust the row.
 * `below` (a fraction of the page) prefers rows under that height, for pages where two tables end in the same total.
 */
export function findRow(p: Page, label: string, values: (string | null)[], below = 0): RowHit | null {
  const { lines } = prep(p);
  const want = values.map((v) => (v ? figure(v) : ""));
  const need = want.filter(Boolean);
  if (!need.length) return null;
  const lab = words(label), group = lab.filter((w) => !/^(sub|(sub)?totals?)$/.test(w));
  type Cand = { i: number; cells: (Item | null)[]; label: RowHit["label"]; score: number; from: number; to: number; head: Item[] };
  let best: Cand | null = null;
  lines.forEach((l, i) => {
    const toks = l.items.flatMap((it) => splitItem(it));
    // the figures may start at any token: two tables printed side by side share their lines
    for (let start = 0; start < toks.length; start++) {
      if (figure(toks[start].s) !== need[0]) continue;
      let k = start;
      const cells: (Item | null)[] = [];
      let ok = true;
      for (const w of want) {
        if (!w) { cells.push(null); continue; }
        let j = k;
        while (j < toks.length && figure(toks[j].s) !== w) j++;
        if (j === toks.length) { ok = false; break; }
        cells.push(toks[j]); k = j + 1;
      }
      if (!ok) break; // starting further right cannot find more
      const first = toks[start].x;
      // the words right before the first figure, back to the figure of a neighbouring table
      let a = start - 1;
      const near: Item[] = [];
      while (a >= 0 && !(isFigure(toks[a].s) && near.some((t) => /\p{L}/u.test(t.s)))) near.unshift(toks[a--]);
      const tight = words(near.filter((t) => !isFigure(t.s)).map((t) => t.s).join(" "));
      // A label may wrap to lines above or below, which carry no figures. Lines that do are other rows: their names do not count.
      // Figures are set flush right, so a longer one starts further left than ours: what counts is where it ends.
      const left = (x: Line) => x.items.filter((it) => it.x < first - 2).flatMap(splitItem).filter((t) => !isFigure(t.s) || t.x + t.w <= first).map((t) => t.s).join(" ");
      const bare = (x: Line | undefined): x is Line => !!x && !x.items.flatMap(splitItem).some((t) => t.x + t.w > first && isFigure(t.s));
      const own = words(left(l));
      const around = (step: number, n: number) => {
        const out: Line[] = [];
        for (let q = 1; q <= n && bare(lines[i + step * q]); q++) out.push(lines[i + step * q]);
        return out;
      };
      const beside = words([...around(-1, 4).reverse(), l, ...around(1, 2)].map(left).join(" "));
      const edge = first + toks[start].w, amount = (x: Line) => { const t = x.items.flatMap(splitItem).find((t) => Math.abs(t.x + t.w - edge) < 3 && isFigure(t.s)); return t ? Number(figure(t.s)) : 0; };
      const named = (name: string[]) => covers(group, name) === 1 && name.length <= group.length + 2;
      /** The lines of the heading that ends in line `q`, when they carry the name of the group. Long names run over up to four lines. */
      const titled = (q: number): Line[] | undefined => {
        const out: Line[] = [];
        for (let n = q; n >= 0 && n > q - 4 && bare(lines[n]); n--) { out.unshift(lines[n]); if (named(words(out.map(left).join(" ")))) return out; }
        return undefined;
      };
      /**
       * The heading a "Subtotal" adds up to: upwards past its own lines, and past every group inside it that has its own subtotal.
       * It is the one whose lines add up to this figure; where none do, the nearest.
       */
      const heading = (): Line[] | undefined => {
        let nearest = -1, fits = false;
        for (let q = i - 1, inner = 0, sum = 0, rows = 0; q >= 0; q--) {
          const x = lines[q], name = words(left(x));
          if (!bare(x)) {
            if (fits) return undefined;
            if (!inner) { sum += amount(x); rows++; }
            if (SUM.test(name.join(""))) inner++;
            continue;
          }
          // the first half of a name that runs on in the next line is no heading
          if (!name.length || NOTE.test(left(x)) || (!bare(lines[q + 1]) && /^\s*\p{Ll}/u.test(left(lines[q + 1])))) continue;
          // a line that starts small carries on the line above it: one heading
          if (inner) { inner--; while (q > 0 && /^\s*\p{Ll}/u.test(left(lines[q])) && bare(lines[q - 1])) q--; continue; }
          if (nearest < 0) nearest = q;
          fits ||= rows > 0 && Math.abs(sum - Number(need[0])) <= rows;
          const t = fits && titled(q);
          if (t) return t;
        }
        return !fits && nearest >= 0 ? titled(nearest) : undefined;
      };
      /** The heading of a group with this one line in it: what follows is another heading or a total. */
      const alone = (): Line[] | undefined => {
        const next = (step: number) => { let q = i + step; while (lines[q] && NOTE.test(lines[q].text)) q += step; return q; }, down = lines[next(1)];
        return !down || (bare(down) && !!words(left(down)).length) || /^(sub ?)?totals?\b/.test(words(left(down)).join(" ")) ? titled(next(-1)) : undefined;
      };
      let where: RowHit["label"] = null, score = 0, head: Line[] | undefined;
      // figures of a chart beside the table, or a rank, are not a name
      const other = lab.some((w) => /\d/.test(w)) ? own : own.filter((w) => /\p{L}/u.test(w));
      if (covers(lab, tight) >= 0.99 && tight.length <= lab.length + 3) { where = "beside"; score = 4; }
      else if (covers(lab, beside) >= 0.75 && (other.length === 0 || other.some((w) => lab.includes(w)))) { where = "beside"; score = 3; }
      else if (own.length === 0 ? (head = lines.slice(0, i).reverse().filter((x) => bare(x) && covers(lab, words(left(x))) === 1).slice(0, 1)).length : group.length && (head = SUM.test(own.join("")) ? heading() : alone())) { where = "heading"; score = 2; }
      if (score && l.y / p.h >= below) score += 0.5;
      if (!best || score > best.score) {
        // keep to this table when another one stands on the same line
        const lone = near.length ? near[0].x : first;
        const last = cells.reduce((m, c) => Math.max(m, c ? c.x + c.w : 0), 0);
        const more = toks.slice(k).some((t) => /\p{L}{2,}/u.test(t.s));
        best = { i, cells, label: where, score, from: a >= 0 && score >= 4 ? lone : -1, to: more && score >= 4 ? last : Infinity, head: head?.flatMap((x) => x.items).filter((x) => x.x < first - 2) ?? [] };
      }
    }
  });
  const b = best as Cand | null;
  if (!b) return null;
  const ink = lines[b.i].items.flatMap(splitItem).filter((x) => x.x >= b.from - 1 && x.x + x.w <= b.to + 1);
  const hull = (items: Item[]): Box[] => {
    const xs = items.filter((x) => !/^[\s.·]*$/.test(x.s)); if (!xs.length) return [];
    const x0 = Math.min(...xs.map((x) => x.x)), x1 = Math.max(...xs.map((x) => x.x + x.w)), y0 = Math.min(...xs.map((x) => x.y)), y1 = Math.max(...xs.map((x) => x.y + x.h));
    return [[round(x0 / p.w), round(y0 / p.h), round((x1 - x0) / p.w), round((y1 - y0) / p.h)]];
  };
  const box = (it: Item): Box => [round(it.x / p.w), round(it.y / p.h), round(it.w / p.w), round(it.h / p.h)];
  return { row: [...hull(ink), ...hull(b.head)], cells: b.cells.map((c) => (c ? box(c) : null)), label: b.label };
}

/**
 * Figures told in a sentence instead of a table: "turnover days were 15.5 days, 12.1 days and 13.7 days in 2023, 2024 and 2025".
 * The label and all values, in order, must stand within a few lines; the closest group wins.
 */
export function findProse(p: Page, label: string, values: (string | null)[], span = 8): RowHit | null {
  const { lines } = prep(p), bare = (v: string) => v.replace(/[^\d.]/g, "").replace(/^\.+|\.+$/g, "");
  const want = values.map((v) => (v ? bare(v) : "")), lab = words(label), first = want.find(Boolean);
  if (!lab.length || want.filter(Boolean).length < 2) return null;
  const toks = lines.flatMap((l, i) => l.items.flatMap(splitItem).map((t) => ({ t, i, v: bare(t.s) })));
  let best: { from: number; to: number; cells: (Item | null)[] } | null = null;
  toks.forEach((s, n) => {
    if (s.v !== first) return;
    let k = n;
    const cells: (Item | null)[] = [];
    for (const w of want) {
      if (!w) { cells.push(null); continue; }
      while (k < toks.length && toks[k].i <= s.i + span && toks[k].v !== w) k++;
      if (k === toks.length || toks[k].i > s.i + span) return;
      cells.push(toks[k++].t);
    }
    const to = toks[k - 1].i;
    if (best && to - s.i >= best.to - best.from) return;
    if (covers(lab, words(lines.slice(Math.max(0, s.i - 1), to + 1).map((l) => l.text).join(" "))) < 1) return;
    best = { from: s.i, to, cells };
  });
  const b = best as { from: number; to: number; cells: (Item | null)[] } | null;
  if (!b) return null;
  const box = (it: Item): Box => [round(it.x / p.w), round(it.y / p.h), round(it.w / p.w), round(it.h / p.h)];
  return { row: boxes(p, lines.slice(b.from, b.to + 1).flatMap((l) => l.items.map((item) => ({ item, from: 0, to: 1 })))), cells: b.cells.map((c) => (c ? box(c) : null)), label: "beside" };
}

/** Some filings set several figures in one text run: cut it at the spaces. */
function splitItem(it: Item): Item[] {
  if (!/\s/.test(it.s.trim())) return [it];
  const out: Item[] = [];
  const re = /\S+/g;
  for (let m; (m = re.exec(it.s)); ) out.push({ s: m[0], x: it.x + (it.w * m.index) / it.s.length, y: it.y, w: (it.w * m[0].length) / it.s.length, h: it.h });
  return out;
}

/** The passage around a quote, as readable text: used when no page image can be shown. */
export function passage(p: Page, quote: string, around = 2): string {
  const { lines } = prep(p);
  const q = squash(quote);
  const all = lines.map((l) => squash(l.text));
  let acc = "", start = 0, end = lines.length - 1;
  const pos = all.join("").indexOf(q);
  if (pos >= 0) {
    for (let i = 0; i < all.length; i++) { if (acc.length <= pos) start = i; acc += all[i]; if (acc.length >= pos + q.length) { end = i; break; } }
  }
  return lines.slice(Math.max(0, start - around), Math.min(lines.length, end + around + 1)).map((l) => l.text).join(" ");
}
