import type { Analysis } from "../core/assemble.ts";
import type { Filing as Read } from "../core/read.ts";
import type { Doc } from "./doc.ts";

/**
 * The reader's own filings, kept in this browser and nowhere else: the PDF, its text, and every task that has come back.
 * A reload or a closed tab costs nothing, and the same file is never paid for twice.
 */
export type Cover = { code: string; name: string; zh: string; pages: number; at: number; cover: Blob | null };
export type Book = Cover & { stock: string | null; file: Blob; read: Read };
export type Result = { code: string; A: Analysis; state: Doc["state"] };

const wait = <T,>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
let base: Promise<IDBDatabase> | null = null;
const open = () => (base ??= new Promise((ok, no) => {
  const r = indexedDB.open("filings", 1);
  r.onupgradeneeded = () => { for (const s of ["cover", "book", "result"]) r.result.createObjectStore(s, { keyPath: "code" }); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error("blocked"));
}));
const store = async (name: string, mode: IDBTransactionMode) => (await open()).transaction(name, mode).objectStore(name);

/** Storage may be missing, full or switched off. Then nothing is kept, and the page works without it. */
const calm = async <T,>(f: () => Promise<T>, none: T): Promise<T> => { try { return await f(); } catch { base = null; return none; } };
export const covers = () => calm(async () => (await wait<Cover[]>((await store("cover", "readonly")).getAll())).sort((a, b) => b.at - a.at), []);
export const take = (code: string) => calm(async () => {
  const get = async <T,>(name: string) => wait<T | undefined>((await store(name, "readonly")).get(code));
  const c = await get<Cover>("cover"), b = await get<Omit<Book, keyof Cover>>("book"), r = await get<Result>("result");
  return c && b && r ? { ...c, ...b, ...r } : null;
}, null);
export const keepBook = ({ stock, file, read, ...cover }: Book) => calm(async () => { await wait((await store("book", "readwrite")).put({ code: cover.code, stock, file, read })); await wait((await store("cover", "readwrite")).put(cover)); }, undefined);
export const keepResult = (r: Result) => calm(async () => { await wait((await store("result", "readwrite")).put(r)); }, undefined);
export const drop = (code: string) => calm(async () => { for (const s of ["cover", "book", "result"]) await wait((await store(s, "readwrite")).delete(code)); }, undefined);

/** A name for a file that depends on its content alone (cyrb53). */
export function nameOf(data: ArrayBuffer): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (const x of new Uint8Array(data)) { a = Math.imul(a ^ x, 2654435761); b = Math.imul(b ^ x, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `u${(4294967296 * (2097151 & b) + (a >>> 0)).toString(16).padStart(14, "0")}`;
}
