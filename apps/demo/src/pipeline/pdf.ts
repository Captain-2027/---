import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { openOptions } from "../core/open.ts";
const require = createRequire(import.meta.url);
// pdf.js looks for these when it loads; reading text needs neither
(globalThis as any).DOMMatrix ??= class {};
(globalThis as any).Path2D ??= class {};
const pdfjs = require("pdfjs-dist/legacy/build/pdf.js");
export const CMAPS = join(dirname(require.resolve("pdfjs-dist/package.json")), "cmaps");

export async function openPdf(path: string) {
  const cmap = async (name: string) => new Uint8Array(readFileSync(join(CMAPS, `${name}.bcmap`)));
  return pdfjs.getDocument({ data: new Uint8Array(readFileSync(path)), ...openOptions(cmap) }).promise;
}
