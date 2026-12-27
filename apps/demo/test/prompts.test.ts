import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { askPrompt, taskPrompt, type Templates } from "../src/core/prompts.ts";
import { TASKS } from "../src/core/select.ts";
import { page } from "./helpers.ts";

const names = ["_rules", "_investors", "investors", "ask", "route", ...TASKS];
const tpl = Object.fromEntries(names.map((n) => [n, readFileSync(new URL(`../prompts/${n}.md`, import.meta.url), "utf8")])) as Templates;
const pages = [page(7, "Mr. Zhu founded the company.")], zhu = [{ en: "Mr. Zhu Zhaojiang", zh: "竺兆江", p: 3 }];

test("every prompt gives the pages first, then the task, and leaves no gap unfilled", () => {
  for (const t of [...TASKS, "investors"] as const) for (const lang of ["both", "zh", "en"] as const) {
    const s = taskPrompt(tpl, t, pages, lang, zhu);
    assert.ok(!s.includes("{{"), `${t} ${lang}`);
    assert.ok(s.indexOf("Mr. Zhu founded") < s.indexOf("Task:") && s.indexOf("Task:") < s.indexOf("Before you reply"), `${t} ${lang}`);
    assert.equal(s.includes("竺兆江"), lang !== "en");
    assert.ok(s.endsWith("Reply with the JSON object only."));
  }
});

test("a question stands at the very end, after the pages, the rules and what was asked before", () => {
  const s = askPrompt(tpl, "Who founded it?", pages, "zh", [{ q: "What is it?", a: "A phone maker." }], zhu);
  const at = ["Mr. Zhu founded", "Rules", "Earlier in this conversation", "Question: Who founded it?"].map((x) => s.indexOf(x));
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
  assert.ok(at.every((x) => x > 0) && s.endsWith("Who founded it?") && !s.includes("{{"));
});
