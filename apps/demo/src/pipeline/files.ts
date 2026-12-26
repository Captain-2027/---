import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Templates } from "../core/prompts.ts";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const CACHE = join(ROOT, ".cache");
/** The answers of the samples: Claude's replies to the prompts of this folder, checked against the pages and corrected. */
export const ANSWERS = join(ROOT, "data", "answers");

export type Source = { code: string; url: string; sha256: string; name: { en: string; zh: string }; short: { en: string; zh: string }; published: string };
export const sources = (): Source[] => JSON.parse(readFileSync(join(ROOT, "data", "sources.json"), "utf8"));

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
