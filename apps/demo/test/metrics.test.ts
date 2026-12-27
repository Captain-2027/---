import { test } from "node:test";
import assert from "node:assert/strict";
import { cover, flags, LIMITS, oneoff, ratios, type FlagKey } from "../src/core/metrics.ts";
import type { Statements } from "../src/core/schema.ts";

const FY = (y: number) => ({ key: `FY${y}`, end: `${y}-12-31`, months: 12, audited: true });
const HALF = (y: number) => ({ key: `6M${y}`, end: `${y}-06-30`, months: 6, audited: false });
type Lines = Record<string, (string | null)[]>;
/** Two years and two half years; balance sheets at the end of 2024, 2025 and June 2026. */
function S(pl: Lines, bs: Lines = {}, cf: Lines = {}, more: Partial<Statements> = {}): Statements {
  let c = 0;
  const rows = (x: Lines) => Object.entries(x).map(([key, values]) => ({ key, row: key, p: 1, values, c: c++ }));
  return { unit: "RMB'000", currency: "RMB", periods: [FY(2024), FY(2025), HALF(2025), HALF(2026)], dates: [{ key: "FY2024", end: "2024-12-31" }, { key: "FY2025", end: "2025-12-31" }, { key: "6M2026", end: "2026-06-30" }],
    pl: rows(pl), bs: rows(bs), cf: rows(cf), ratios: [], ...more } as Statements;
}
const level = (key: FlagKey, s: Statements | undefined, more: object = {}) => flags({ ...(s ? { statements: s } : {}), ...more } as any).find((f) => f.key === key)?.level;

test("a loss in the last full year is high, in the latest part year only it is watched", () => {
  assert.equal(level("loss", S({ profit: ["100", "(1)", "50", "60"] })), "high");
  assert.equal(level("loss", S({ profit: ["(900)", "100", "50", "(60)"] })), "watch");
  assert.equal(level("loss", S({ profit: ["(900)", "100", "50", "60"] })), "clear");
  assert.equal(level("cash", S({ profit: ["1", "1", "1", "1"] }, {}, { operating: ["10", "10", "10", "(10)"] })), "watch");
  assert.equal(level("cash", S({ profit: ["1", "1", "1", "1"] })), "unknown", "nothing printed, nothing claimed");
});

test("gross margin: two points down is watched, five is high, and the worse of year and part year counts", () => {
  const gm = (...v: number[]) => S({ revenue: ["1,000", "1,000", "1,000", "1,000"], gross_profit: v.map(String), profit: ["1", "1", "1", "1"] });
  assert.equal(level("margin", gm(300, 281, 300, 300)), "clear");
  assert.equal(level("margin", gm(300, 280, 300, 300)), "watch");
  assert.equal(level("margin", gm(300, 300, 300, 250)), "high");
  assert.equal(level("margin", gm(300, 330, 300, 340)), "clear");
  assert.equal(LIMITS.margin.watch, 2);
});

test("a printed ratio is used before our own, and says so", () => {
  const s = S({ revenue: ["1,000", "1,000", "1,000", "1,000"], gross_profit: ["300", "250", "300", "300"], profit: ["1", "1", "1", "1"] }, {}, {},
    { ratios: [{ key: "gross_margin", row: "Gross margin", p: 2, periods: ["FY2024", "FY2025"], values: ["30.4%", "29.9%"], how: null, c: 7 } as any] });
  const r = ratios(s).find((x) => x.key === "gross_margin")!;
  assert.deepEqual(r.points.map((p) => [p.value, p.printed]), [[30.4, true], [29.9, true], [30, false], [30, false]]);
  assert.deepEqual(r.points[1].refs, [{ c: 7, k: 1 }]);
});

test("a return on equity printed for a half year is not set beside full years", () => {
  const s = S({ profit: ["100", "120", "60", "70"] }, { total_equity: ["900", "1,100", "1,200"] }, {},
    { ratios: [{ key: "roe", row: "Return on equity", p: 2, periods: ["FY2025", "6M2026"], values: ["12.4%", "12.2%"], how: null, c: 7 } as any] });
  assert.deepEqual(ratios(s).find((x) => x.key === "roe")!.points.map((p) => p.value), [null, 12.4, null, null]);
});

test("one-off items count net, and only gains can make the check high", () => {
  const item = (amount: string, gain: boolean, ...periods: string[]) => ({ periods, amount, gain, said: { p: 1, q: "x", c: 9 } });
  const s = (pbt: string[], ...special: any[]) => S({ profit_before_tax: pbt, profit: pbt }, {}, {}, { special });
  const million = ["100,000", "100,000", "50,000", "50,000"];
  assert.equal(level("oneoff", s(million, item("RMB60.0 million", true, "FY2025"))), "high");
  assert.equal(level("oneoff", s(million, item("RMB60.0 million", false, "FY2025"))), "watch", "a loss of the same size is only read with care");
  assert.equal(level("oneoff", s(million, item("RMB60.0 million", true, "FY2025"), item("RMB50.0 million", false, "FY2025"))), "clear", "they cancel out");
  assert.equal(level("oneoff", s(million, item("RMB19.0 million", true, "FY2025"))), "clear");
  assert.equal(level("oneoff", s(million, item("RMB90.0 million", true, "FY2024"))), "clear", "an older year is over");
  assert.equal(oneoff(s(["(100,000)", "(100,000)", "1", "1"], item("RMB30.0 million", false, "FY2025")))[1].value, -30);
});

test("cash and deposits against loans due within a year; then current assets against current liabilities", () => {
  const p = { profit: ["1", "1", "1", "1"] };
  assert.equal(level("debt", S(p, { cash: ["100", "100", "50"], borrowings_current: ["60", "60", "80"] })), "high");
  assert.equal(level("debt", S(p, { cash: ["100", "100", "50"], investments: ["0", "0", "40"], borrowings_current: ["60", "60", "80"] })), "clear", "deposits count as money at hand");
  assert.equal(level("debt", S(p, { cash: ["100", "100", "90"], borrowings_current: ["60", "60", "80"], current_assets: ["1", "1", "200"], current_liabilities: ["1", "1", "240"] })), "watch");
  assert.equal(level("debt", S(p, { cash: ["100", "100", "90"] })), "unknown");
  assert.equal(cover(S(p, { cash: ["100", "100", "50"], borrowings_current: ["60", null, "80"] }))[1].value, null, "no loans, no ratio");
  assert.equal(level("equity", S(p, { total_equity: ["5", "5", "(5)"] })), "high");
});

test("receivables: a full year of 150 days is high; a part year over the limit is watched", () => {
  const rec = (a: number, b: number, c: number) => S({ revenue: ["365,000", "365,000", "182,500", "182,500"], profit: ["1", "1", "1", "1"] }, { receivables: [a, b, c].map((n) => n.toLocaleString("en-US")) });
  assert.equal(level("receivables", rec(50_000, 50_000, 50_000)), "clear");
  assert.equal(level("receivables", rec(160_000, 160_000, 50_000)), "high", "the full year decides");
  assert.equal(level("receivables", rec(50_000, 50_000, 250_000)), "watch");
});

test("inventories: 20% more days than the year before is watched; 50% is high in a full year, while a part year only calls for a look", () => {
  const inv = (a: number, b: number, c: number) => S({ cost: ["(365,000)", "(365,000)", "(182,500)", "(182,500)"], profit: ["1", "1", "1", "1"] }, { inventories: [a, b, c].map((n) => n.toLocaleString("en-US")) });
  // days: first year on its closing balance, later ones on the mean of opening and closing
  assert.equal(level("inventories", inv(50_000, 50_000, 50_000)), "clear");
  assert.equal(level("inventories", inv(50_000, 72_000, 72_000)), "watch");
  assert.equal(level("inventories", inv(50_000, 150_000, 150_000)), "high");
  assert.equal(level("inventories", inv(50_000, 50_000, 120_000)), "watch", "stock built up for a season");
  assert.equal(level("inventories", S({ profit: ["1", "1", "1", "1"] })), undefined, "no stock, no check");
  // from three days to seven is twice as long and means nothing
  assert.equal(level("inventories", inv(3_000, 11_000, 11_000)), "clear");
  assert.deepEqual(ratios(inv(500, 3_000, 60_000)).find((r) => r.key === "inventory_days")!.points.map((p) => p.value), [0.5, 1.8, null, 32]);
});

test("customers and suppliers: five largest, or one alone", () => {
  const trade = (top5: string, top1: string | null) => ({ top5: [{ period: "FY2025", pct: top5, p: 1, q: "x", c: 1 }], top1: top1 ? [{ period: "FY2025", pct: top1, p: 1, q: "x", c: 2 }] : [], who: null });
  const both = (c: object, s: object) => ({ revenue: { unit: "", currency: "", periods: ["FY2025"], by_product: null, by_region: null, customers: c, suppliers: s } });
  const two = (c5: string, c1: string | null, s5: string, s1: string | null) => { const x = both(trade(c5, c1), trade(s5, s1)); return [level("customers", undefined, x), level("suppliers", undefined, x)]; };
  assert.deepEqual(two("29.9%", null, "49.9%", null), ["clear", "clear"]);
  assert.deepEqual(two("30.0%", "12.0%", "50.0%", "20.0%"), ["watch", "watch"]);
  assert.deepEqual(two("35.0%", "30.0%", "55.0%", "50.0%"), ["high", "high"], "one alone carries much of it");
  assert.deepEqual(two("50.0%", null, "70.0%", null), ["high", "high"]);
});

test("connected transactions by their class in the Listing Rules", () => {
  const k = (continuing: boolean, ...exempt: (string | null)[]) => level("related", undefined, { risks: { top: [], recent: [], related: { continuing, items: exempt.map((e) => ({ p: 1, q: "x", exempt: e })) } } });
  assert.equal(k(false), "clear");
  assert.equal(k(true, "full", "full"), "clear");
  assert.equal(k(true, "full", "partial"), "watch");
  assert.equal(k(true, "partial", "none"), "high");
  assert.equal(k(true, null), "watch", "class not told");
});

test("the worst checks come first", () => {
  const f = flags({ statements: S({ revenue: ["1,000", "1,000", "1,000", "1,000"], gross_profit: ["300", "270", "300", "300"], profit: ["5", "(5)", "5", "5"] }) } as any);
  assert.deepEqual(f.slice(0, 2).map((x) => [x.key, x.level]), [["loss", "high"], ["margin", "watch"]]);
});
