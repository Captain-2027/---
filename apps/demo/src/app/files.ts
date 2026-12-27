declare const __SITE__: boolean;
/** Files published beside the page. A single-file copy of the page carries them inside itself instead. */
const inside = (globalThis as any).__FILES__ as Record<string, string> | undefined;
/**
 * Where this copy of the page stands: on claude.ai, in one file opened from a disk, or on a public site.
 * The last two show the samples only, hold a part of each filing and cannot reach Claude.
 */
export type Where = "claude" | "file" | "site";
export const where: Where = inside ? "file" : typeof __SITE__ !== "undefined" && __SITE__ ? "site" : "claude";
export const path = (p: string) => inside?.[p] ?? p;
export async function get<T>(p: string): Promise<T> {
  if (inside?.[p]) return JSON.parse(inside[p]);
  const r = await fetch(p);
  if (!r.ok) throw new Error(`${p}: ${r.status}`);
  return r.json();
}
