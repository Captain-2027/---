import { useSyncExternalStore } from "react";
import { nextId, type Investor } from "../core/entity.ts";

/**
 * What people say about an investor match: the same one, or a different one that then gets its own ID.
 * Shared by everyone who opens the page; kept in this browser where the shared store is not available.
 */
export type Word = { v: "yes" | "no"; id?: string };
type Words = Record<string, Word>;
const KEY = "investor-words";
const stored = (): Words => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } };
const keep = (w: Words) => { try { localStorage.setItem(KEY, JSON.stringify(w)); } catch { /* a private window: kept until the page closes */ } };

let all: Words = stored(), db: any = null, started = false;
const heard = new Set<() => void>();
const set = (w: Words) => { all = w; heard.forEach((f) => f()); };
const valid = (x: any): x is Word => x && (x.v === "yes" || x.v === "no") && (x.id === undefined || /^INV-\d{4,6}$/.test(x.id));

async function start() {
  if (started) return;
  started = true;
  db = await (globalThis as any).claude?.use?.("db").catch(() => null);
  db?.collection("confirmed").onSnapshot((s: any) => {
    const w: Words = {};
    for (const d of s.docs) { const x = d.data(); if (valid(x)) w[d.id] = { ...x }; }
    set(w);
  }, () => { db = null; });
}

export function useWords(): Words {
  return useSyncExternalStore((f) => { heard.add(f); start(); return () => heard.delete(f); }, () => all);
}
/** `v` null takes the answer back. */
export async function tell(key: string, v: Word["v"] | null, index: Investor[]) {
  const before = all, next = { ...all };
  if (v === null) delete next[key];
  else next[key] = v === "yes" ? { v } : { v, id: nextId([...index, ...Object.values(all).filter((x) => x.id).map((x) => ({ id: x.id! }))]) };
  set(next);
  if (!db) return keep(next);
  try { await (v === null ? db.doc(`confirmed/${key}`).delete() : db.doc(`confirmed/${key}`).set(next[key])); }
  catch { set(before); }
}
