import type { Picture } from "./doc.ts";
import { openOptions } from "../core/open.ts";
import { upright } from "../core/read.ts";
import { get } from "./files.ts";

/** pdf.js and its character maps are fetched only when a PDF has to be read. */
const HOSTS = ["https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/", "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/"];
const script = (src: string) => new Promise<void>((ok, no) => {
  const s = document.createElement("script");
  s.src = src; s.onload = () => ok(); s.onerror = () => { s.remove(); no(new Error(src)); };
  document.head.append(s);
});
let lib: Promise<any> | null = null;
async function load() {
  const g = globalThis as any;
  for (const h of HOSTS) try {
    if (!g.pdfjsLib) await script(`${h}pdf.min.js`);
    // with the worker code on the page pdf.js runs here and needs no Worker, which a sandbox may refuse
    if (!g.pdfjsWorker) await script(`${h}pdf.worker.min.js`);
    return g.pdfjsLib;
  } catch { /* the next host */ }
  throw new Error("pdf.js");
}
export const pdfjs = () => { lib ??= load(); lib.catch(() => { lib = null; }); return lib; };

let maps: Promise<Record<string, string>> | null = null;
const cmap = async (name: string) => {
  const m = await (maps ??= get<Record<string, string>>("cmaps.json"));
  if (!m[name]) throw new Error(`character map ${name}`);
  return Uint8Array.from(atob(m[name]), (c) => c.charCodeAt(0));
};
export async function openPdf(data: ArrayBuffer) {
  const l = await pdfjs();
  return l.getDocument({ data: new Uint8Array(data), ...openOptions(cmap) }).promise;
}

/** One page as an image, sideways tables turned upright (by `turn` when it is known). Pages are drawn one after another: pdf.js shares its canvas state between them. */
let queue: Promise<unknown> = Promise.resolve();
const inTurn = <T,>(f: () => Promise<T>): Promise<T> => { const run = queue.then(f); queue = run.catch(() => {}); return run; };
export const drawPage = (pdf: any, n: number, turn?: number): Promise<Picture> => inTurn(async () => {
  const { blob, one } = await draw(pdf, n, 1240, turn);
  return { url: URL.createObjectURL(blob), w: one.width, h: one.height, x0: 0.13, x1: 0.87, cuts: [] };
});
/** The first page, small. */
export const drawCover = (pdf: any): Promise<Blob | null> => inTurn(async () => (await draw(pdf, 1, 540)).blob).catch(() => null);
async function draw(pdf: any, n: number, width: number, turn?: number) {
  const page = await pdf.getPage(n), { view } = await upright(page, turn), one = view(1), vp = view(width / Math.min(one.width, one.height));
  const c = document.createElement("canvas");
  c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  await page.render({ canvasContext: c.getContext("2d")!, viewport: vp }).promise;
  page.cleanup?.();
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/webp", 0.9));
  if (!blob) throw new Error("canvas");
  return { blob, one };
}
