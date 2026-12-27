import type { Page, Chapter } from "./types.ts";
import { toItems, turnOf, printedLabel } from "./layout.ts";
import { toChapters } from "./chapters.ts";
import { readNames, type Name } from "./names.ts";

export type Filing = { pages: Page[]; chapters: Chapter[]; marks: { title: string; page: number }[]; names: Name[] };

const han = (s: string) => (s.match(/[\u3400-\u9fff]/g)?.length ?? 0) > (s.match(/[a-z]/gi)?.length ?? 0);
/** Is this the Chinese version of a filing? The page rules, the prompts and the proofs all read English. */
export const inChinese = (texts: string[]) => texts.filter(han).length > texts.length / 2;

/** Bookmarks with physical pages. `doc` is a pdf.js document (same API in Node and in the browser). */
export async function readMarks(doc: any): Promise<{ title: string; page: number }[]> {
  const outline = (await doc.getOutline()) ?? [];
  // some filings wrap everything in one root bookmark
  const top = outline.length === 1 && outline[0].items?.length > 5 ? outline[0].items : outline;
  const marks: { title: string; page: number }[] = [];
  for (const o of top) {
    try {
      const dest = typeof o.dest === "string" ? await doc.getDestination(o.dest) : o.dest;
      if (!dest) continue;
      const page = typeof dest[0] === "number" ? dest[0] + 1 : (await doc.getPageIndex(dest[0])) + 1;
      marks.push({ title: o.title, page });
    } catch { /* a broken bookmark is skipped; the chapter check reports what is missing */ }
  }
  return marks;
}

/**
 * A page of pdf.js with its text, and the view in which that text stands upright. Tables too wide for the page are printed
 * sideways, about seven pages in a filing: the terms of earlier rounds, the holders, rankings, breaches. Read as they lie
 * they come out as single words. `as` gives the turn when it is known.
 */
export async function upright(page: any, as?: number) {
  const raw = (await page.getTextContent({ includeMarkedContent: false })).items as any[], plain = page.getViewport({ scale: 1 }), turn = (as ?? turnOf(raw, plain.transform)) as 0 | 90 | 270;
  return { raw, plain, turn, view: (scale: number) => (turn ? page.getViewport({ scale, rotation: (page.rotate + turn) % 360 }) : page.getViewport({ scale })) };
}

export async function readPage(doc: any, n: number): Promise<Page> {
  const page = await doc.getPage(n), { raw, plain, turn, view } = await upright(page), vp = view(1);
  const items = toItems(raw, vp.transform);
  page.cleanup?.();
  // the number at the foot of a sideways table stands upright
  const label = printedLabel(turn ? toItems(raw, plain.transform) : items, plain.height);
  return { n, label, w: vp.width, h: vp.height, items, ...(turn ? { turn } : {}) };
}

export async function readFiling(doc: any, onPage?: (n: number, total: number) => unknown): Promise<Filing> {
  const marks = await readMarks(doc);
  const pages: Page[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    pages.push(await readPage(doc, n));
    await onPage?.(n, doc.numPages);
  }
  const chapters = toChapters(marks, doc.numPages);
  return { pages, marks, chapters, names: readNames(pages, chapters) };
}
