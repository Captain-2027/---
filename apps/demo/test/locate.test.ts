import { test } from "node:test";
import assert from "node:assert/strict";
import { findProse, findQuote, findRow } from "../src/core/locate.ts";
import { inMillion, num, toMillion } from "../src/core/num.ts";
import type { Page } from "../src/core/types.ts";

const page = (rows: [number, [number, string][]][]): Page => ({
  n: 1, label: "1", w: 600, h: 800,
  items: rows.flatMap(([y, cells]) => cells.map(([x, s]) => ({ s, x, y, w: s.length * 5, h: 10 }))),
});

test("numbers as printed", () => {
  assert.equal(num("(206,885)"), -206885);
  assert.equal(num("18.7%"), 18.7);
  assert.equal(num("–"), null);
  assert.equal(num("NM"), null);
  assert.equal(num("US$17 million"), 17);
  assert.equal(num("HK$1,245.50 million"), 1245.5);
  assert.equal(num("(3.4)"), -3.4);
  assert.equal(toMillion("RMB’000"), 0.001);
  assert.equal(toMillion("RMB million"), 1);
  assert.deepEqual(["US$29.0 million", "US$9,500,000", "HK$1.2 billion", "30.0"].map(inMillion), [29, 9.5, 1200, 30]);
});

test("a quote is found across lines and quote styles", () => {
  const p = page([[100, [[50, "we ranked eighth in the global mobile"]]], [114, [[50, "phone market with a “market” share of 1.7%."]]]]);
  const h = findQuote(p, 'eighth in the global mobile phone market with a "market" share of 1.7%');
  assert.ok(h?.exact);
  assert.equal(h!.boxes.length, 2);
  assert.equal(findQuote(p, "we ranked first in the global mobile phone market"), null);
});

test("full stops count only inside numbers", () => {
  const p = page([[100, [[50, "Each of Black Ant No.3, Shanghai Yiyong and 16 patents in U.S. 57 others"]]], [114, [[50, "a share of 1"], [110, ".7% in 2025."]]]]);
  assert.ok(findQuote(p, "Each of Black Ant No.3, Shanghai Yiyong")?.exact);
  assert.ok(findQuote(p, "16 patents in U.S. 57 others")?.exact);
  assert.ok(findQuote(p, "a share of 1.7% in 2025")?.exact, "a number cut into two items");
  assert.equal(findQuote(p, "a share of 17% in 2025"), null);
});

test("figures told in a sentence", () => {
  const p = page([
    [100, [[50, "Our inventory turnover days decreased from 15.5 days in 2023 to 12.1"]]],
    [114, [[50, "days in 2024, and increased from 12.1 days in 2024 to 13.7 days in 2025."]]],
  ]);
  const h = findProse(p, "Inventory turnover days", ["15.5", "12.1", null, "13.7"]);
  assert.equal(h?.label, "beside");
  assert.equal(h!.row.length, 2);
  assert.equal(h!.cells[2], null);
  assert.ok(h!.cells[3]![1] > h!.cells[0]![1]);
  assert.equal(findProse(p, "Inventory turnover days", ["15.5", "13.7", "12.1"]), null, "the order counts");
  assert.equal(findProse(p, "Receivable turnover days", ["15.5", "12.1"]), null, "the name counts");
});

test("a row is found by its values, with the wrapped label above", () => {
  const p = page([
    [100, [[50, "General and administrative"]]],
    [112, [[56, "expenses"], [250, "8"], [300, "(1,808,227)"], [380, "(1,995,428)"]]],
    [124, [[50, "Other income"], [250, "6"], [300, "426,543"], [380, "782,117"]]],
  ]);
  const h = findRow(p, "General and administrative expenses", ["(1,808,227)", "(1,995,428)"]);
  assert.equal(h?.label, "beside");
  assert.equal(h!.cells.length, 2);
  assert.ok(Math.abs(h!.cells[1]![0] - 380 / 600) < 1e-3);
  assert.equal(findRow(p, "Other income", ["426,543", "999,999"]), null);
});

test("a wrong label is reported", () => {
  const p = page([[100, [[50, "Finance costs"], [300, "(79,732)"], [380, "(81,966)"]]]]);
  assert.equal(findRow(p, "Revenue", ["(79,732)", "(81,966)"])!.label, null);
});

test("several figures in one text run are split", () => {
  const p = page([[100, [[50, "Total current assets"], [300, "40,131,938 38,809,119"]]]]);
  const h = findRow(p, "Total current assets", ["40,131,938", "38,809,119"]);
  assert.ok(h);
  assert.ok(h!.cells[1]![0] > h!.cells[0]![0]);
});

test("a label that wraps below its figures", () => {
  const p = page([
    [100, [[50, "CloudAlpha"], [200, "US$15 million"], [320, "3,175,300"], [420, "3.66%"]]],
    [112, [[56, "Capital"], [200, "(HK$117.65"]]],
  ]);
  assert.equal(findRow(p, "CloudAlpha Capital", ["3,175,300", "3.66%"])?.label, "beside");
});

test("a subtotal without a name is accepted under its heading, not under another row", () => {
  const p = page([
    [40, [[50, "Current assets"]]],
    ...[52, 64, 76, 88, 100].map((y, i) => [y, [[50, `Item ${i}`], [300, `12${i}`], [380, `14${i}`]]] as [number, [number, string][]]),
    [112, [[300, "290,495"], [380, "442,120"]]],
  ]);
  assert.equal(findRow(p, "Current assets", ["290,495", "442,120"])?.label, "heading");
  assert.equal(findRow(p, "Total equity", ["290,495", "442,120"])?.label, null);
});

test("a row cannot borrow the name of the row above it", () => {
  const p = page([
    [40, [[50, "Total current assets"], [300, "120"], [380, "140"]]],
    [52, [[50, "Total current liabilities"], [300, "90"], [380, "95"]]],
    [64, [[300, "30"], [380, "45"]]],
  ]);
  assert.equal(findRow(p, "Total current assets", ["90", "95"])?.label, null);
  assert.equal(findRow(p, "Total current liabilities", ["30", "45"])?.label, null);
});

test("the sign counts: a charge in brackets is not a gain", () => {
  const p = page([[40, [[50, "Loss for the year"], [300, "(206,885)"], [380, "(1,234)"]]]]);
  assert.equal(findRow(p, "Loss for the year", ["(206,885)", "(1,234)"])?.label, "beside");
  assert.equal(findRow(p, "Loss for the year", ["206,885", "1,234"]), null);
});

test("two tables printed side by side keep their own rows", () => {
  const row = (y: number, a: string[], b: string[]): [number, [number, string][]] =>
    [y, [...a.map((s, i) => [[60, 80, 180, 220][i], s] as [number, string]), ...b.map((s, i) => [[320, 340, 440, 480][i], s] as [number, string])]];
  const p = page([
    [60, [[60, "The Company ranked first with a share of 5.2% in China."]]],
    row(100, ["3", "Company E", "156", "2.9%"], ["3", "Company C", "78", "3.0%"]),
    row(114, ["4", "Company I", "151", "2.9%"], ["4", "The Company", "69", "5.2%"]),
  ]);
  const i = findRow(p, "Company I", ["2.9%"])!, own = findRow(p, "The Company", ["5.2%"])!;
  assert.ok(Math.abs(i.row[0][1] - 114 / 800) < 1e-3, "same share, other line");
  assert.ok(i.row[0][0] + i.row[0][2] < 0.5, "the box stops before the second table");
  assert.ok(Math.abs(own.row[0][1] - 114 / 800) < 1e-3 && own.row[0][0] > 0.5, "the table row, not the sentence above it");
});

test("of two equal totals the one below the rows is taken", () => {
  const p = page([[100, [[50, "Total"], [300, "138,896"]]], [400, [[50, "Total"], [300, "138,896"]]]]);
  assert.ok(findRow(p, "Total", ["138,896"], 0.3)!.row[0][1] > 0.4);
  assert.ok(findRow(p, "Total", ["138,896"])!.row[0][1] < 0.2);
});
