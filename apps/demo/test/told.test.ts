import test from "node:test";
import assert from "node:assert/strict";
import { assemble, type Filing } from "../src/core/assemble.ts";
import { loose, looseIn, told } from "../src/core/told.ts";
import { page } from "./helpers.ts";

const filing: Filing = { code: "00000", name: { en: "Test", zh: "" }, short: { en: "Test", zh: "" }, url: null, published: null, pages: 3, labels: [null, null, null], chapters: [] };
const v = (s: string) => told(s).map((f) => f.v);

test("a figure is read with its unit, in both languages", () => {
  assert.deepEqual(v("RMB32.6 million, or 3,260万元, and 0.33亿元"), [32.6e6, 32.6e6, 0.33e8]);
  assert.deepEqual(v("毛利率由20.9%降至18.7%"), [20.9, 18.7]);
  assert.deepEqual(v("HK$4.5, 5.0 and 6.0 million"), [4.5e6, 5e6, 6e6], "one unit for the whole list");
});
test("years, dates, codes and rule numbers are not figures", () => {
  assert.deepEqual(v("In 2025, by June 30, 2026, stock 688036, Rule 8.05(1), Chapter 18C, 2026年6月30日, 第8.05条, 3 factories, 5G"), []);
});
test("a table may print a figure in thousands", () => {
  const p = page(1, "Revenue  32,617  40,115");
  assert.deepEqual(loose("Revenue rose from RMB32.6 million to RMB40.1 million", [p]), []);
  assert.deepEqual(loose("Revenue rose from RMB32.6 million to RMB41.1 million, up 23.0%", [p]), ["RMB41.1 million", "23.0%"]);
  assert.deepEqual(loose("12 factories in fifteen provinces", [page(2, "We have twelve factories in 15 provinces")]), []);
});
test("a figure that an answer says it has calculated is not looked for", () => {
  const p = [page(1, "Cash was RMB185.1 million; monthly burn RMB12.3 million")];
  assert.deepEqual(looseIn("Cash was RMB185.1 million [1]. That is about 15 months (calculated) [1].", p), []);
  assert.deepEqual(looseIn("现金人民币1.851亿元[1]，约够15个月[1]。", p), ["15"]);
});

test("a sentence keeps a figure its page does not print, and says so; a stake in a table goes", () => {
  const pages = [page(1, "Margin fell to 18.7% in 2025 because memory chips cost more"), page(2, "Alpha Limited held approximately 23.22% of our Company"), page(3, "Alpha Limited  188,300,750  19.16%", "Alpha is owned as to 31.88% by our founder")];
  const said = { zh: "毛利率由20.9%降到18.7%", en: "Margin fell to 18.7%", p: 1, q: "Margin fell to 18.7% in 2025 because memory chips cost more" };
  const holder = { name: "Alpha Limited", role: { en: "Founder owns 31.88%" }, before: "23.22%", after: "19.16%", p: 2, q: "Alpha Limited held approximately 23.22% of our Company", p2: 3, q2: "Alpha Limited 188,300,750 19.16%", p3: 3, q3: "Alpha is owned as to 31.88% by our founder" };
  const make = (h: object) => assemble({ risks: { top: [], related: { continuing: false, items: [] }, recent: [said] }, deal: { net: null, uses: [], control: null, holders: [h], basis: null, investors: [], total: null } } as any, pages, filing);
  const a = make(holder), x = a.raw.risks!.recent[0] as any, h = a.raw.deal!.holders[0] as any;
  assert.deepEqual(a.cites[x.c].odd, { zh: ["20.9%"], en: [] });
  assert.deepEqual([a.cites[h.c].p, a.cites[h.c2].p, a.cites[h.c3].p, h.before, h.after], [2, 3, 3, "23.22%", "19.16%"]);
  assert.equal(a.cites[h.c].odd, undefined);
  assert.equal(a.dropped.length, 0);

  const b = make({ ...holder, p2: null, q2: null, p3: null, q3: null }), k = b.raw.deal!.holders[0] as any;
  assert.deepEqual([k.before, k.after], ["23.22%", null], "the stake after is on none of its pages");
  assert.deepEqual(b.cites[k.c].odd, { zh: [], en: ["31.88%"] });
  assert.deepEqual(b.dropped.map((d) => [d.what, d.q]), [["Alpha Limited.after", "19.16%"]]);
});
