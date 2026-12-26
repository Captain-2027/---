/**
 * How every filing is opened, in Node and in the browser.
 *
 * Chinese text in these files is set in fonts that name their characters by number (Adobe-CNS1 and the like).
 * Without the character maps pdf.js drops that text silently, and a model that sees only "Mr. Zhu" will guess a
 * Chinese name. So the maps are always supplied: `cmap(name)` returns the bytes of `<name>.bcmap` from pdfjs-dist.
 */
export function openOptions(cmap: (name: string) => Promise<Uint8Array>) {
  class CharacterMaps {
    async fetch({ name }: { name: string }) { return { cMapData: await cmap(name), compressionType: 1 }; }
  }
  return {
    // closes the font-program hole in pdf.js 3.x (CVE-2024-4367)
    isEvalSupported: false,
    disableFontFace: true, useSystemFonts: false, verbosity: 0,
    // the address is never requested: the factory above answers instead
    cMapUrl: "cmaps/", cMapPacked: true, CMapReaderFactory: CharacterMaps, useWorkerFetch: false,
  };
}
