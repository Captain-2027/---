import type { Analysis } from "../core/assemble.ts";
import type { Frame } from "../core/frame.ts";
import type { Name } from "../core/names.ts";
import type { Loc } from "../core/schema.ts";
import type { TaskKey } from "../core/select.ts";
import type { Box, Chapter, Page } from "../core/types.ts";
import type { Ref } from "../core/metrics.ts";
import { get, path, where } from "./files.ts";
import { drawPage, openPdf } from "./pdf.ts";

export type Picture = Frame & { url: string; w: number; h: number };
/** An answer with its references: `at[n]` is the index in `A.cites` of reference [n]. */
export type Reply = { a: string; at: Record<number, number> };
export type QA = { q: Loc; zh?: Reply; en?: Reply };
export type Reading = { pages: Page[]; chapters: Chapter[]; names: Name[] };
export type TaskState = "wait" | "run" | "fail" | "done";

/** One open prospectus. A sample arrives complete; an uploaded one fills in as its tasks finish. */
export type Doc = {
  code: string; sample: boolean; A: Analysis; qa: QA[];
  state: Record<TaskKey, TaskState>;
  /** Why the last task failed: a code of the page's Claude call, or "invalid". */
  error?: string;
  /** The pages this copy holds, when it does not hold the whole filing. */
  only?: number[];
  picture(n: number): Promise<Picture>;
  text(): Promise<Reading>;
};
export const DONE: Doc["state"] = { profile: "done", revenue: "done", statements: "done", risks: "done", market: "done", deal: "done" };

type Packed = { A: Analysis; qa: QA[]; info: Record<string, [number, number, number, number, number[]]> };
/** Page text of a sample, packed: label, width, height, then text and position of every run. */
type PackedText = { names: Name[]; pages: [string | null, number, number, (string | number)[]][] };

export async function openSample(code: string): Promise<Doc> {
  const d = await get<Packed>(`data/${code}.json`);
  let pdf: Promise<any> | null = null, text: Promise<Reading> | null = null;
  const pics = new Map<number, Promise<Picture>>(), only = where === "claude" ? undefined : Object.keys(d.info).map(Number).sort((a, b) => a - b);
  const picture = async (n: number): Promise<Picture> => {
    const i = d.info[n], url = path(`pages/${code}/${n}.webp`), size = i && { w: i[0], h: i[1], x0: i[2], x1: i[3], cuts: i[4] };
    if (i && (await opens(url))) return { url, ...size };
    if (only) throw new Error("page");
    // a page no answer refers to, or a picture that did not arrive: drawn from the PDF
    pdf ??= fetch(path(`pdf/${code}.pdf`)).then((r) => { if (!r.ok) throw new Error("pdf"); return r.arrayBuffer(); }).then(openPdf);
    pdf.catch(() => { pdf = null; });
    return { ...(await drawPage(await pdf, n)), ...size };
  };
  return {
    code, sample: true, A: d.A, qa: d.qa, state: DONE, only,
    picture: (n) => { let p = pics.get(n); if (!p) { pics.set(n, (p = picture(n))); p.catch(() => pics.delete(n)); } return p; },
    text: () => (text ??= get<PackedText>(`text/${code}.json`).then((t) => ({ chapters: d.A.filing.chapters, names: t.names, pages: t.pages.map(unpack) }))),
  };
}
/** The page before or after page `n`. A copy that holds a part of the filing goes to the nearest page it has. */
export const beside = (n: number, way: 1 | -1, last: number, only?: number[]): number | undefined =>
  only ? (way > 0 ? only : [...only].reverse()).find((x) => (x - n) * way > 0) : n + way >= 1 && n + way <= last ? n + way : undefined;
export const opens = (url: string) => { const i = new Image(); i.src = url; return i.decode().then(() => true, () => false); };
const unpack = ([label, w, h, v]: PackedText["pages"][number], i: number): Page => {
  const items: Page["items"] = [];
  for (let k = 0; k < v.length; k += 5) items.push({ s: v[k] as string, x: v[k + 1] as number, y: v[k + 2] as number, w: v[k + 3] as number, h: v[k + 4] as number });
  return { n: i + 1, label, w, h, items };
};
/** The marks of a pick, page by page. */
export function placed(A: Analysis, at: Ref[]): { n: number; boxes: Box[] }[] {
  const m = new Map<number, Box[]>();
  for (const r of at) {
    const c = A.cites[r.c];
    if (!c) continue;
    const one = r.k === undefined ? null : (r.pct ? c.pct : c.cells)?.[r.k];
    m.set(c.p, [...(m.get(c.p) ?? []), ...(one ? [one] : c.boxes)]);
  }
  return [...m].map(([n, boxes]) => ({ n, boxes }));
}

const rows = new WeakMap<Analysis, Map<number, { row: string; values: (string | null)[]; pct?: (string | null)[] }>>();
/** What the filing prints at a figure: the name of the row and the value in that column. */
export function printedAt(A: Analysis, r: Ref): { label: string; value: string } | null {
  let m = rows.get(A);
  if (!m) {
    m = new Map();
    const walk = (x: any): void => {
      if (Array.isArray(x)) x.forEach(walk);
      else if (x && typeof x === "object") { if (typeof x.c === "number" && typeof x.row === "string" && Array.isArray(x.values)) m!.set(x.c, x); else if (typeof x.c === "number" && typeof x.share === "string" && typeof x.name === "string") m!.set(x.c, { row: x.name, values: [x.share] }); Object.values(x).forEach(walk); }
    };
    walk(A.raw);
    rows.set(A, m);
  }
  const x = m.get(r.c);
  if (!x || r.k === undefined) return null;
  const v = r.pct ? x.pct?.[r.k] : x.values[r.k];
  return v ? { label: x.row, value: v } : null;
}
