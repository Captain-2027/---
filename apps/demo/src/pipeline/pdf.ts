import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const pdfjs = require("pdfjs-dist/legacy/build/pdf.js");

export async function openPdf(path: string) {
  const data = new Uint8Array(readFileSync(path));
  // isEvalSupported: false closes the font-program hole in pdf.js 3.x (CVE-2024-4367)
  return pdfjs.getDocument({ data, isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0 }).promise;
}
