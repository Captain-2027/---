import type { TaskKey } from "./select.ts";
import type { Page } from "./types.ts";
import { tagged } from "./select.ts";
import { namesOn, type Name } from "./names.ts";
import { simplified } from "./simplified.ts";

export type Lang = "zh" | "en";
export type Templates = Record<TaskKey | "_rules" | "_investors" | "investors" | "ask" | "route", string>;

/** A second place of proof, shown where one passage often does not hold the whole fact. */
const MORE = ', "p2": 31, "q2": "..."}';
const LANG: Record<Lang | "both", { rule: string; loc: string; said: string }> = {
  both: {
    rule: "- Every text field is given in two languages: `zh` in Simplified Chinese and `en` in English. Both say the same thing.",
    loc: '{"zh": "...", "en": "..."}',
    said: '{"zh": "...", "en": "...", "p": 9, "q": "..."}',
  },
  zh: {
    rule: "- Write text fields in Simplified Chinese, under the key `zh`. Keep `q`, `row`, `name` and `short` as printed in English.",
    loc: '{"zh": "..."}',
    said: '{"zh": "...", "p": 9, "q": "..."}',
  },
  en: {
    rule: "- Write text fields in English, under the key `en`.",
    loc: '{"en": "..."}',
    said: '{"en": "...", "p": 9, "q": "..."}',
  },
};

/** Chinese names found by code on any page of the filing, for the entities that occur on these pages. */
const nameList = (names: Name[], pages: Page[], lang: Lang | "both") => {
  const n = lang === "en" ? [] : namesOn(names, pages);
  return n.length ? `<names>\n${n.map((x) => `${x.en} = ${simplified(x.zh)}`).join("\n")}\n</names>\n\n` : "";
};

const fill = (t: string, lang: Lang | "both") => {
  const { rule, loc, said } = LANG[lang], more = said.slice(0, -1) + MORE;
  // with "+" the fields stand among others, without braces of their own
  return t.replaceAll("{{LANG}}", rule).replaceAll("{{LOC}}", loc).replaceAll("{{SAID}}", said).replaceAll("{{SAID2}}", more).replaceAll("{{SAID+}}", said.slice(1, -1)).replaceAll("{{SAID2+}}", more.slice(1, -1));
};

export function taskPrompt(tpl: Templates, task: TaskKey | "investors", pages: Page[], lang: Lang | "both", names: Name[] = []): string {
  const body = tpl[task].replace("{{INVESTORS}}", tpl._investors.trim());
  return `${fill(tpl._rules, lang)}\n${fill(body, lang)}\n${nameList(names, pages, lang)}<filing>\n${tagged(pages)}\n</filing>\n\nReply with the JSON object only.`;
}

export function routePrompt(tpl: Templates, question: string, chapters: { key: string; title: string }[]): string {
  const list = chapters.map((c) => `- ${c.key}: ${c.title}`).join("\n");
  return `${tpl.route}\nChapters:\n${list}\n\nQuestion: ${question}`;
}

export function askPrompt(tpl: Templates, question: string, pages: Page[], lang: Lang, before: { q: string; a: string }[], names: Name[] = []): string {
  const rules = tpl.ask.replaceAll("{{ANSWER_LANG}}", lang === "zh" ? "Simplified Chinese" : "English");
  const past = before.length ? `\nEarlier in this conversation:\n${before.map((b) => `Q: ${b.q}\nA: ${b.a}`).join("\n")}\n` : "";
  return `${rules}\n${nameList(names, pages, lang)}<filing>\n${tagged(pages)}\n</filing>\n${past}\nQuestion: ${question}`;
}
