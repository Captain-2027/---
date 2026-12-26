import { test } from "node:test";
import assert from "node:assert/strict";
import { findQuote, findRow } from "../src/core/locate.ts";
import { num, toMillion } from "../src/core/num.ts";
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
});

test("a quote is found across lines and quote styles", () => {
  const p = page([[100, [[50, "we ranked eighth in the global mobile"]]], [114, [[50, "phone market with a “market” share of 1.7%."]]]]);
  const h = findQuote(p, 'eighth in the global mobile phone market with a "market" share of 1.7%');
  assert.ok(h?.exact);
  assert.equal(h!.boxes.length, 2);
  assert.equal(findQuote(p, "we ranked first in the global mobile phone market"), null);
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
