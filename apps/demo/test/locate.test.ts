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

test("words of a narrow cell are found although other cells stand between them on the page", () => {
  // drawn cell by cell: the left cell runs over two lines, and so does the right one
  const p = page([[100, [[50, "Fund managed by"]]], [114, [[50, "Orient Capital"]]], [100, [[300, "a licensed manager"]]], [114, [[300, "based in Hong Kong"]]]]);
  assert.ok(findQuote(p, "Fund managed by Orient Capital"), "in the order the file draws the page");
  assert.ok(findQuote(p, "a licensed manager based in Hong Kong"));
  assert.ok(findQuote(p, "Fund managed by a licensed manager"), "line by line still works");
  assert.equal(findQuote(p, "Orient Capital manages the fund"), null);
});

test("a rough figure is the figure, however its mark is drawn", () => {
  const p = page([[100, [[50, "1"], [70, "Company A"], [300, "~"], [308, "23.7%"]]], [114, [[50, "2"], [70, "Company B"], [300, "~21.0%"]]]]);
  for (const v of ["~23.7%", "23.7%", "～23.7%"]) assert.equal(findRow(p, "Company A", [v])?.label, "beside", v);
  assert.equal(findRow(p, "Company B", ["~21.0%"])?.label, "beside");
  assert.equal(findRow(p, "Company B", ["~23.7%"])?.label ?? null, null);
});

test("a subtotal finds its group past other headings when the lines add up", () => {
  const cells = (y: number, name: string, ...v: string[]): [number, [number, string][]] => [y, [[60, name], ...v.map((s, i) => [300 + 80 * i, s] as [number, string])]];
  const p = page([
    [40, [[60, "West Lake Area"]]], [52, [[60, "Water service"]]], [60, [[400, "(1)"]]], cells(64, "standard boats", "40,000", "40.0"), cells(76, "chartered boats", "30,000", "30.0"),
    [88, [[60, "Buses"]]], cells(100, "tour buses", "10,000", "10.0"), cells(112, "Sub-total", "80,000", "80.0"),
    [124, [[60, "Canal Area"]]], [136, [[60, "Water service"]]], cells(148, "night show", "15,000", "15.0"), cells(160, "Sub-total", "15,000", "15.0"),
    [172, [[60, "Lake Resort"]]], cells(184, "Management service", "5,000", "5.0"), [196, [[60, "Total"], [285, "1,100,000"], [380, "100.0"]]],
  ]);
  assert.equal(findRow(p, "West Lake Area", ["80,000", "80.0"])?.label, "heading");
  assert.equal(findRow(p, "Buses", ["80,000", "80.0"])?.label, null, "the lines under it make up only part of this");
  assert.equal(findRow(p, "Canal Area", ["15,000", "15.0"])?.label, "heading");
  assert.equal(findRow(p, "West Lake Area", ["15,000", "15.0"])?.label, null, "the lines under it do not add up to this");
  assert.equal(findRow(p, "Lake Resort", ["5,000", "5.0"])?.label, "heading", "a group of one line");
  assert.equal(findRow(p, "Water service", ["40,000", "40.0"])?.label, null, "one line of several is not the group");
});

test("a line called Subtotal carries the name of its group", () => {
  const cells = (y: number, x: number, name: string, ...v: string[]): [number, [number, string][]] => [y, [[x, name], ...v.map((s, i) => [300 + 80 * i, s] as [number, string])]];
  const p = page([
    [40, [[50, "Actuator modules"]]],
    cells(52, 60, "Direct drive", "10,000", "20.0"), cells(64, 60, "Quasi-direct drive", "5,000", "10.0"), cells(76, 60, "Subtotal", "15,000", "30.0"),
    [88, [[50, "Robots"]]],
    cells(100, 60, "Wheeled", "20,000", "40.0"), cells(112, 60, "Legged", "15,000", "30.0"), cells(124, 60, "Subtotal", "35,000", "70.0"),
    cells(136, 50, "Total", "50,000", "100.0"),
  ]);
  const a = findRow(p, "Actuator modules", ["15,000", "30.0"])!, b = findRow(p, "Robots", ["35,000", "70.0"])!;
  assert.equal(a.label, "heading");
  assert.equal(b.label, "heading");
  assert.equal(b.row.length, 2, "the line and the heading are both marked");
  assert.ok(Math.abs(b.row[0][1] - 124 / 800) < 0.01 && Math.abs(b.row[1][1] - 88 / 800) < 0.01);
  assert.equal(findRow(p, "Actuator modules", ["35,000", "70.0"])?.label, null, "not the subtotal of the next group");
  assert.equal(findRow(p, "Wheeled", ["35,000", "70.0"])?.label, null, "not one of its own lines");
});

test("a longer figure in the next row is still a figure of that row", () => {
  // set flush right: 9,000 starts further right than 120,000
  const p = page([[40, [[50, "Total current assets"], [300, "120,000"], [400, "140,000"]]], [54, [[50, "Total current liabilities"], [310, "9,000"], [410, "9,500"]]]]);
  assert.equal(findRow(p, "Total current liabilities", ["9,000", "9,500"])?.label, "beside");
  assert.equal(findRow(p, "Total current assets", ["9,000", "9,500"])?.label, null);
});

test("the heading of a group may run over four lines", () => {
  const cells = (y: number, x: number, name: string, ...v: string[]): [number, [number, string][]] => [y, [[x, name], ...v.map((s, i) => [300 + 80 * i, s] as [number, string])]];
  const p = page([
    [40, [[50, "AI and big data"]]], [52, [[50, "infrastructure"]]], [64, [[50, "software and related"]]], [76, [[50, "technical services"]]],
    cells(88, 60, "Infrastructure software", "20,000", "20.0"), [100, [[60, "Comprehensive software"]]], cells(112, 60, "and services", "40,000", "40.0"), cells(124, 60, "Sub-total", "60,000", "60.0"),
    cells(136, 50, "Consulting services", "40,000", "40.0"), cells(148, 50, "Total", "100,000", "100.0"),
  ]);
  const h = findRow(p, "AI and big data infrastructure software and related technical services", ["60,000", "60.0"])!;
  assert.equal(h.label, "heading");
  assert.ok(Math.abs(h.row[1][1] - 40 / 800) < 0.01 && h.row[1][3] > 36 / 800, "all four lines are marked");
  assert.equal(findRow(p, "Technical services and robots", ["60,000", "60.0"])?.label, null);
});

test("figures of a chart beside a ranking are not the name of the row", () => {
  const p = page([
    [40, [[120, "2030E-2035E"], [200, "3.0%"], [440, "Our Group"]]],
    [50, [[60, "0.61"], [140, "0.62"], [380, "1."], [560, "12.0%"]]],
    [60, [[400, "(Product: Tin Hee Pills)"]]],
    [90, [[380, "2."], [440, "Company B"], [560, "11.6%"]]],
  ]);
  assert.equal(findRow(p, "Our Group", ["12.0%"])?.label, "beside");
  assert.equal(findRow(p, "Company B", ["12.0%"])?.label ?? null, null);
  // where the name is a number itself, another number is another name
  const y = page([[40, [[50, "2024"]]], [52, [[50, "2025"], [300, "7,000"]]]]);
  assert.notEqual(findRow(y, "2024", ["7,000"])?.label, "beside");
});
