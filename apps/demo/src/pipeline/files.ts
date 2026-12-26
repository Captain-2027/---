import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Templates } from "../core/prompts.ts";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const CACHE = join(ROOT, ".cache");
/** The answers of the samples: Claude's replies to the prompts of this folder, checked against the pages and corrected. */
export const ANSWERS = join(ROOT, "data", "answers");
/** Replies for filings the prompts were not written on, as they came back. They are for testing and hold known mistakes. */
export const TRIALS = join(ROOT, "data", "trials");

export type Source = { code: string; url: string; sha256: string; name: { en: string; zh: string }; short: { en: string; zh: string }; published: string };
export const sources = (): Source[] => JSON.parse(readFileSync(join(ROOT, "data", "sources.json"), "utf8"));
/** The samples, or the filings asked for by code: any of those in data/filings.json. */
export function chosen(want: string[]): Source[] {
  const own = sources(), all = JSON.parse(readFileSync(join(ROOT, "data", "filings.json"), "utf8")) as { code: string; name: string; zh?: string; url: string; sha256: string; published: string }[];
  return !want.length ? own : want.map((code) => {
    const s = own.find((x) => x.code === code), f = all.find((x) => x.code === code);
    if (!s && !f) throw new Error(`${code} is not in data/filings.json`);
    return s ?? { ...f!, name: { en: f!.name, zh: f!.zh ?? "" }, short: { en: f!.name, zh: f!.zh ?? "" } };
  });
}

export function templates(): Templates {
  const names = ["_rules", "_investors", "investors", "profile", "revenue", "statements", "risks", "market", "deal", "route", "ask"] as const;
  return Object.fromEntries(names.map((n) => [n, readFileSync(join(ROOT, "prompts", `${n}.md`), "utf8").trim() + "\n"])) as Templates;
}

export function dir(...p: string[]): string {
  const d = join(CACHE, ...p);
  mkdirSync(d, { recursive: true });
  return d;
}
export const has = existsSync;
export const json = (p: string) => JSON.parse(readFileSync(p, "utf8"));
