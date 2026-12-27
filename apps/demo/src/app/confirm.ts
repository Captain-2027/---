import { useSyncExternalStore } from "react";
import { nextId, type Investor } from "../core/entity.ts";

/**
 * What people say about an investor match: the same one, or a different one that then gets its own ID.
 * Shared by everyone who opens the page. Someone who may only read the shared answers, or has no shared store,
 * can still answer: `here` marks an answer that only this browser keeps.
 */
export type Word = { v: "yes" | "no"; id?: string; here?: true };
type Words = Record<string, Word>;
/** `null`: a shared answer taken back in this browser only. */
type Own = Record<string, Word | null>;
const KEY = "investor-words";
const stored = (): Own => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } };
const keep = (w: Own) => { try { localStorage.setItem(KEY, JSON.stringify(w)); } catch { /* a private window: kept until the page closes */ } };
const valid = (x: any): x is Word => x && (x.v === "yes" || x.v === "no") && (x.id === undefined || /^INV-\d{4,6}$/.test(x.id));
const put = <T,>(w: Record<string, T>, key: string, x?: T): Record<string, T> => { const { [key]: _, ...rest } = w; return x === undefined ? rest : { ...rest, [key]: x }; };

/** The shared answers, and over them this browser's own. An ID that a shared answer has given out since is not used twice. */
export function join(shared: Words, own: Own): Words {
  const w = { ...shared }, used = new Set(Object.values(shared).map((x) => x.id));
  for (const [k, x] of Object.entries(own)) if (x === null) delete w[k]; else if (valid(x) && (!x.id || !used.has(x.id))) w[k] = { ...x, here: true };
  return w;
}

let own = stored(), shared: Words = {}, all = join(shared, own), db: any = null, started = false;
const heard = new Set<() => void>();
const show = () => { all = join(shared, own); heard.forEach((f) => f()); };

async function start() {
  if (started) return;
  started = true;
  db = await (globalThis as any).claude?.use?.("db").catch(() => null);
  db?.collection("confirmed").onSnapshot((s: any) => {
    shared = {};
    for (const d of s.docs) { const x = d.data(); if (valid(x)) shared[d.id] = { ...x }; }
    show();
  }, () => { db = null; });
}

export function useWords(): Words {
  return useSyncExternalStore((f) => { heard.add(f); start(); return () => heard.delete(f); }, () => all);
}
/** `v` null takes the answer back. */
export async function tell(key: string, v: Word["v"] | null, index: Investor[]) {
  const said: Word | undefined = v === null ? undefined : v === "yes" ? { v } : { v, id: nextId([...index, ...Object.values(all).flatMap((x) => (x.id ? [{ id: x.id }] : []))]) };
  const was = shared[key];
  if (db) {
    own = put(own, key); shared = put(shared, key, said); show();
    try { await (said ? db.doc(`confirmed/${key}`).set(said) : db.doc(`confirmed/${key}`).delete()); return keep(own); }
    catch { shared = put(shared, key, was); }
  }
  own = put<Word | null>(own, key, said ?? (was ? null : undefined));
  keep(own); show();
}
