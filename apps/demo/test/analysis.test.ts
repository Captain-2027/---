import { test } from "node:test";
import assert from "node:assert/strict";
import { assemble, join, type Filing } from "../src/core/assemble.ts";
import { mend, SCHEMA } from "../src/core/schema.ts";
import { shortZh } from "../src/core/names.ts";
import { cover } from "../src/core/cover.ts";
import { frame } from "../src/core/frame.ts";
import { Book } from "../src/app/book.ts";
import { say } from "../src/app/say.ts";
import { chapterTitle } from "../src/app/i18n.ts";
import { page, text } from "./helpers.ts";

const filing: Filing = { code: "01234", name: { en: "A Ltd", zh: "" }, short: { en: "A", zh: "" }, url: null, published: null, pages: 3, labels: [], chapters: [] };
const periods = [{ key: "FY2024", end: "2024-12-31", months: 12, audited: true }, { key: "FY2025", end: "2025-12-31", months: 12, audited: true }, { key: "6M2025", end: "2025-06-30", months: 6, audited: false }, { key: "6M2026", end: "2026-06-30", months: 6, audited: true }];
const statements = (rev: (string | null)[] | null, profit: string[]) => ({
  unit: "RMB'000", currency: "RMB", periods, dates: [{ key: "FY2024", end: "2024-12-31" }, { key: "FY2025", end: "2025-12-31" }],
  pl: [...(rev ? [{ key: "revenue", row: "Revenue", p: 1, values: rev }] : []), { key: "profit", row: "Profit for the year", p: 1, values: profit }], bs: [], cf: [], ratios: [],
});
const sheet = (rev: string[] | null, profit: string[]) => page(1, ...(rev ? [`Revenue  ${rev.join("  ")}`] : ["Other income  1,000  1,000  500  500"]), `Profit for the year  ${profit.join("  ")}`);
const none = { top1: [], top5: [], who: null };
const book = (rev: string[] | null, profit: string[], more: object = {}, lang: "zh" | "en" = "zh") => new Book(assemble({ statements: statements(rev, profit), ...more } as any, [sheet(rev, profit)], filing), lang);

test("results in words: up, down, into profit, into loss", () => {
  assert.equal(text(say("results", book(["1,000,000", "1,200,000", "500,000", "700,000"], ["100,000", "150,000", "60,000", "50,000"]))),
    "2025 年收入增 20.0%，净利润增 50.0% 至 1.50 亿元。2026 年上半年净利润 5,000 万元，同比降 16.7%。");
  assert.match(text(say("results", book(["1,000,000", "900,000", "500,000", "700,000"], ["(100,000)", "50,000", "(60,000)", "(50,000)"]))), /^2025 年收入降 10\.0%，扭亏为盈，净利润 5,000 万元。2026 年上半年亏损 5,000 万元，同比收窄 16\.7%。$/);
  assert.match(text(say("results", book(["1,000,000", "900,000", "500,000", "700,000"], ["100,000", "(50,000)", "60,000", "(70,000)"], {}, "en"))), /Revenue fell 10\.0% in 2025\. It fell to a loss of RMB50\.0m\./);
});

test("a company without revenue is said to have none", () => {
  const b = book(null, ["(100,000)", "(150,000)", "(60,000)", "(70,000)"], { revenue: { unit: "RMB'000", currency: "RMB", periods: ["FY2025"], by_product: null, by_region: null, customers: none, suppliers: none } });
  assert.equal(text(say("earns", b)), "公司还没有收入。");
  assert.match(text(say("results", b)), /^2025 年亏损扩大 50\.0% 至 1\.50 亿元。/);
});

test("a share is worked out when only amounts are printed", () => {
  const p = page(1, "Phones  800  900", "Services  200  300", "Total  1,000  1,200");
  const r = { unit: "RMB million", currency: "RMB", periods: ["FY2024", "FY2025"], by_region: null, customers: none, suppliers: none,
    by_product: { p: 1, rows: [{ row: "Phones", name: { zh: "手机" }, p: 1, values: ["800", "900"], pct: [null, null] }, { row: "Services", name: { zh: "服务" }, p: 1, values: ["200", "300"], pct: [null, null] }], total: { row: "Total", p: 1, values: ["1,000", "1,200"] } } };
  const s = say("earns", new Book(assemble({ revenue: r } as any, [p], filing), "zh"));
  assert.equal(text(s), "2025 年 75.0% 的收入来自手机。");
  assert.equal((s.find((x) => typeof x !== "string") as { how?: string }).how, "900 ÷ 1,200");
});

test("items without proof are left out, and a wrong sum is reported", () => {
  const p = page(1, "Phones  800", "Total  900", "we sell phones to distributors in Africa");
  const a = assemble({ revenue: { unit: "RMB million", currency: "RMB", periods: ["FY2025"], by_region: null, suppliers: none,
    customers: { top1: [], top5: [{ period: "FY2025", pct: "12.7%", p: 1, q: "five largest customers accounted for 12.7% of revenue" }], who: { en: "Distributors", p: 1, q: "we sell phones to distributors in Africa" } },
    by_product: { p: 1, rows: [{ row: "Phones", name: { en: "Phones" }, p: 1, values: ["800"], pct: [null] }], total: { row: "Total", p: 1, values: ["900"] } } } } as any, [p], filing);
  assert.equal(a.raw.revenue!.customers.top5.length, 0);
  assert.equal(a.dropped.length, 1);
  assert.ok(a.raw.revenue!.customers.who);
  assert.equal(a.checks.find((c) => c.key === "by_product")?.ok, false);
});

test("an item may need two places, and goes as a whole when one of them is not there", () => {
  const pages = [page(1, "we used RMB12.3 million of cash a month in the first half of 2026"), page(2, "our cash and facilities will last for 48.8 months from June 30, 2026"), page(3, "nothing of note")];
  const item = (q2: string | null, p2: number | null = 3) => ({ zh: "每月耗现", p: 1, q: "used RMB12.3 million of cash a month in the first half", p2, q2 });
  const make = (...recent: object[]) => assemble({ risks: { top: [], related: { continuing: false, items: [] }, recent } } as any, pages, filing);
  const a = make(item("our cash and facilities will last for 48.8 months"), item("will last for 60 months from June 30, 2026"), item(null, null));
  const two = a.raw.risks!.recent as any[];
  assert.deepEqual(two.map((x) => [x.c, x.c2, x.p2]), [[0, 1, 2], [2, undefined, null]]);
  assert.deepEqual(a.dropped.map((d) => [d.p, d.q]), [[3, "will last for 60 months from June 30, 2026"]]);
  assert.equal(a.cites.length, 3); // nothing is left of the item that went
  const both = join(make(item(null, null)), a).raw.risks!.recent as any[];
  assert.deepEqual([both[0].c, both[0].c2], [1, 2]);
  assert.deepEqual(mend({ top: [], related: { continuing: false, items: [] }, recent: [item("x"), { zh: "a", p: 1, q: "b" }] }, SCHEMA.risks).recent.length, 2);
});

test("a breakdown of one part of revenue is accepted when its percentages say so", () => {
  const make = (total: string) => assemble({ statements: { ...statements(["1,000", "2,000"], ["10", "20"]), periods: periods.slice(0, 2) }, revenue: { unit: "RMB'000", currency: "RMB", periods: ["FY2024", "FY2025"], by_region: null, customers: none, suppliers: none,
    by_product: { p: 2, rows: [{ row: "Fillings", name: { zh: "馅料" }, p: 2, values: ["600", "1,100"], pct: ["60.0", "55.0"] }, { row: "Wrappers", name: { zh: "面皮" }, p: 2, values: ["350", "800"], pct: ["35.0", "40.0"] }], total: { row: "Total", p: 2, values: ["950", total] } } } } as any,
  [page(1, "Revenue  1,000  2,000", "Profit for the year  10  20"), page(2, "Fillings  600  60.0  1,100  55.0", "Wrappers  350  35.0  800  40.0", `Total  950  95.0  ${total}  95.0`)], filing).checks.filter((c) => c.key === "revenue_match").map((c) => c.ok);
  assert.deepEqual(make("1,900"), [true, true]);
  assert.deepEqual(make("1,700"), [true, false]);
});

test("a ranking without shares keeps its rows", () => {
  const p = page(1, "Ranking  Company  GMV of dumplings, 2025 (RMB billion)", "1  The Company  5.6", "2  Company I  5.4", "3  Company J");
  const rows = [["1", "The Company", "5.6"], ["2", "Company I", "5.5"], ["3", "Company J", null]].map(([rank, name, value], i) => ({ rank, name, self: !i, share: null, value, who: null }));
  const a = assemble({ market: { size: null, rivals: [], ranking: [{ product: { zh: "饺子" }, region: { zh: "中国" }, measure: { zh: "GMV" }, year: "2025", p: 1, unit: "RMB billion", rows }] } } as any, [p], filing);
  assert.deepEqual(a.raw.market!.ranking[0].rows.map((r) => r.name), ["The Company", "Company J"]);
  assert.deepEqual(a.dropped.map((d) => d.what), ["ranking.Company I"]);
});

test("amounts of investors in different ways of printing add up", () => {
  const inv = (short: string, amount: string, shares: string, pct: string) => ({ short, name: short, group: null, amount, currency: "USD", hkd_million: null, shares, pct_offer: pct, p: 1, who: { zh: "x" }, who_p: 1, who_q: "GF Fund and Orient are fund managers" });
  const p = page(1, "GF Fund  9,500,000  4,300,000  9.72%", "Orient  19,500,000  8,800,000  19.96%", "GF Fund and Orient are fund managers", "an aggregate amount of US$29.0 million");
  const a = assemble({ deal: { net: null, uses: [], control: null, holders: [], basis: null, investors: [inv("GF Fund", "US$9,500,000", "4,300,000", "9.72%"), inv("Orient", "US$19,500,000", "8,800,000", "19.96%")], total: { amount: "US$29.0 million", currency: "USD", p: 1, q: "an aggregate amount of US$29.0 million" } } } as any, [p], filing);
  assert.deepEqual(a.checks.map((c) => [c.key, c.ok]), [["investors", true]]);
});

test("results that arrive later keep every reference in place", () => {
  const pages = [page(1, "we sell phones to distributors in Africa"), page(2, "no material adverse change since April 30, 2026")];
  const one = assemble({ risks: { top: [], related: { continuing: false, items: [] }, recent: [{ en: "x", p: 2, q: "no material adverse change since April 30, 2026" }] } } as any, pages, filing);
  const two = assemble({ market: { size: { en: "y", p: 1, q: "we sell phones to distributors in Africa" }, ranking: [], rivals: [] } } as any, pages, filing);
  const j = join(one, two);
  assert.equal(j.cites[(j.raw.risks!.recent[0] as any).c].p, 2);
  assert.equal(j.cites[(j.raw.market!.size as any).c].p, 1);
});

test("one malformed row does not cost the view", () => {
  const v = mend({ top: [{ title: { zh: "甲" }, why: { zh: "乙" }, kind: "loss", p: 3, q: "a b c" }, { title: "wrong" }], related: { continuing: true, items: [] }, recent: [] }, SCHEMA.risks);
  assert.equal(v.top.length, 1);
});

test("short Chinese names", () => {
  const all = { 深圳传音控股股份有限公司: "传音控股", "星环信息科技（上海）股份有限公司": "星环信息科技", 青岛啤酒股份有限公司: "青岛啤酒", 北京银行股份有限公司: "北京银行", "保济元和(TCM)有限公司": "保济元和", 深圳市欢创科技股份有限公司: "欢创科技" };
  for (const [a, b] of Object.entries(all)) assert.equal(shortZh(a), b);
});

test("code and names from the cover", () => {
  const p = page(1, "Stock Code: 3364", "SOMETHING CO., LTD.", "某某食品集團股份有限公司");
  assert.deepEqual(cover([p]), { code: "03364", name: "SOMETHING CO., LTD.", zh: "某某食品集團股份有限公司" });
});

test("a view may start only between printed lines", () => {
  const f = frame(page(1, "first line", "second line"));
  assert.ok(f.x0 > 0.05 && f.x1 < 0.2);
  assert.equal(f.cuts.length, 2);
});

test("chapter titles without a rule", () => {
  assert.equal(chapterTitle({ key: "other", title: "BACK COVER" }, "zh"), "封底");
  assert.equal(chapterTitle({ key: "appendix", title: "APPENDIX III - SUMMARY OF CAYMAN MATTERS" }, "en"), "Appendix III - summary of cayman matters");
  assert.equal(chapterTitle({ key: "risk", title: "RISK FACTORS" }, "zh"), "风险因素");
});
