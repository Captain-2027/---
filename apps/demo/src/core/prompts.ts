import type { TaskKey } from "./select.ts";
import type { Page } from "./types.ts";
import { tagged } from "./select.ts";

export type Lang = "zh" | "en";
export type Templates = Record<TaskKey | "_rules" | "ask" | "route", string>;

const LANG: Record<Lang | "both", { rule: string; loc: string; said: string }> = {
  both: {
    rule: "- Every text field is given in two languages: `zh` in Simplified Chinese and `en` in English. Both say the same thing.",
    loc: '{"zh": "...", "en": "..."}',
    said: '{"zh": "...", "en": "...", "p": 9, "q": "..."}',
  },
  zh: {
    rule: "- Write text fields in Simplified Chinese, under the key `zh`. Keep `q`, `row` and names in the original English.",
    loc: '{"zh": "..."}',
    said: '{"zh": "...", "p": 9, "q": "..."}',
  },
  en: {
    rule: "- Write text fields in English, under the key `en`.",
    loc: '{"en": "..."}',
    said: '{"en": "...", "p": 9, "q": "..."}',
  },
};

const fill = (t: string, lang: Lang | "both") =>
  t.replaceAll("{{LANG}}", LANG[lang].rule).replaceAll("{{LOC}}", LANG[lang].loc).replaceAll("{{SAID}}", LANG[lang].said);

export function taskPrompt(tpl: Templates, task: TaskKey, pages: Page[], lang: Lang | "both"): string {
  return `${fill(tpl._rules, lang)}\n${fill(tpl[task], lang)}\n<filing>\n${tagged(pages)}\n</filing>\n\nReply with the JSON object only.`;
}

export function routePrompt(tpl: Templates, question: string, chapters: { key: string; title: string }[]): string {
  const list = chapters.map((c) => `- ${c.key}: ${c.title}`).join("\n");
  return `${tpl.route}\nChapters:\n${list}\n\nQuestion: ${question}`;
}

export function askPrompt(tpl: Templates, question: string, pages: Page[], lang: Lang, before: { q: string; a: string }[]): string {
  const rules = tpl.ask.replaceAll("{{ANSWER_LANG}}", lang === "zh" ? "Simplified Chinese" : "English");
  const past = before.length ? `\nEarlier in this conversation:\n${before.map((b) => `Q: ${b.q}\nA: ${b.a}`).join("\n")}\n` : "";
  return `${rules}\n<filing>\n${tagged(pages)}\n</filing>\n${past}\nQuestion: ${question}`;
}
