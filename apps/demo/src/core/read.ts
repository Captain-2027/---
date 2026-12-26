import type { Page, Chapter } from "./types.ts";
import { toItems, printedLabel } from "./layout.ts";
import { toChapters } from "./chapters.ts";
import { readNames, type Name } from "./names.ts";

export type Filing = { pages: Page[]; chapters: Chapter[]; marks: { title: string; page: number }[]; names: Name[] };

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

export async function readPage(doc: any, n: number): Promise<Page> {
  const page = await doc.getPage(n);
  const vp = page.getViewport({ scale: 1 });
  const tc = await page.getTextContent({ includeMarkedContent: false });
  const items = toItems(tc.items as any[], vp.transform);
  page.cleanup?.();
  return { n, label: printedLabel(items, vp.height), w: vp.width, h: vp.height, items };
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
