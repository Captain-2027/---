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
