import type { Chapter, Page } from "./types.ts";
import { pageText } from "./select.ts";

const norm = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ");
const count = (hay: string, needle: string) => (needle ? hay.split(needle).length - 1 : 0);

/**
 * Pages most likely to answer a question. Plain keyword search: whole phrases count most, rare ones more than common ones,
 * and pages in the suggested chapters come first when scores are close. Returned in page order, within the budget.
 */
export function search(pages: Page[], ch: Chapter[], want: { chapters: string[]; terms: string[] }, budget = 60_000): Page[] {
  const terms = [...new Set(want.terms.map((t) => norm(t).trim()).filter((t) => t.length > 2))];
  const words = [...new Set(terms.flatMap((t) => t.split(" ")).filter((w) => w.length > 3))];
  const keys = [...terms.map((t) => [t, 3] as const), ...words.map((w) => [w, 1] as const)];
  const docs = pages.map((p) => norm(pageText(p)));
  const avg = docs.reduce((s, d) => s + d.length, 0) / Math.max(1, docs.length);
  const score = new Array(pages.length).fill(0);
  for (const [k, w] of keys) {
    const tf = docs.map((d) => count(d, k));
    const df = tf.filter(Boolean).length;
    if (!df) continue;
    const idf = Math.log(1 + (docs.length - df + 0.5) / (df + 0.5));
    tf.forEach((n, i) => { if (n) score[i] += w * idf * ((n * 2.2) / (n + 1.2 * (0.4 + (0.6 * docs[i].length) / avg))); });
  }
  const skip = new Set(["contents", "definitions", "glossary", "cover", "documents", "statutory", "appendix"]);
  const chapterOf = (n: number) => ch.find((c) => n >= c.from && n <= c.to)?.key ?? "other";
  pages.forEach((p, i) => {
    const k = chapterOf(p.n);
    if (want.chapters.includes(k)) score[i] *= 1.6;
    if (skip.has(k) && !want.chapters.includes(k)) score[i] *= 0.3;
  });
  const order = pages.map((_, i) => i).filter((i) => score[i] > 0).sort((a, b) => score[b] - score[a]);
  const out: Page[] = [];
  let chars = 0;
  for (const i of order) {
    const n = pageText(pages[i]).length + 40;
    if (chars + n > budget) break;
    out.push(pages[i]); chars += n;
  }
  return out.sort((a, b) => a.n - b.n);
}

/** Split a streamed reply into the answer and its references. The references come after a line of dashes. */
export function splitAnswer(text: string): { answer: string; refs: { n: number; p: number; q: string }[] } {
  const at = text.search(/^\s*-{3,}\s*$/m);
  const answer = (at < 0 ? text : text.slice(0, at)).trim();
  let refs: any[] = [];
  const tail = at < 0 ? "" : text.slice(at);
  const a = tail.indexOf("["), b = tail.lastIndexOf("]");
  if (a >= 0 && b > a) try { refs = JSON.parse(tail.slice(a, b + 1)); } catch { /* cut off while streaming, or not JSON: no references */ }
  return { answer, refs: Array.isArray(refs) ? refs.filter((r) => Number.isInteger(r?.n) && Number.isInteger(r?.p) && typeof r?.q === "string") : [] };
}
