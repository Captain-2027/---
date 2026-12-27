/** Files published beside the page. A single-file copy of the page carries them inside itself instead. */
const inside = (globalThis as any).__FILES__ as Record<string, string> | undefined;
/** This is that copy: it stands outside claude.ai and cannot reach Claude. */
export const alone = !!inside;
export const path = (p: string) => inside?.[p] ?? p;
export async function get<T>(p: string): Promise<T> {
  if (inside?.[p]) return JSON.parse(inside[p]);
  const r = await fetch(p);
  if (!r.ok) throw new Error(`${p}: ${r.status}`);
  return r.json();
}
