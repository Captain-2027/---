import { test } from "node:test";
import assert from "node:assert/strict";
import { pick, statementPages } from "../src/core/select.ts";
import type { Chapter } from "../src/core/types.ts";
import { page } from "./helpers.ts";

const rows = (n = 5) => Array.from({ length: n }, (_, i) => `Line ${i}  1,234,${100 + i}  2,345,${200 + i}  3,456,${300 + i}`);
const ch = (key: Chapter["key"], from: number, to: number): Chapter => ({ key, title: key, from, to });

test("the three statements are found however their headings are set", () => {
  const pages = [
    page(1, "APPENDIX I", "consolidated statements of financial position of the Group as at December 31, 2025", ...rows()),
    page(2, "APPENDIX I", "Preparation of Historical Financial Information", "Set out below is the Historical Financial Information.", "a", "b", "c", "d", "e", "CONSOLIDATED STATEMENTS OF PROFIT OR LOSS", ...rows()),
    page(3, "APPENDIX I", "CONSOLIDATED   STATEMENTS   OF   FINANCIAL   POSITION", ...rows()),
    page(4, "APPENDIX I", "STATEMENTS OF FINANCIAL POSITION OF THE COMPANY", ...rows()),
    page(5, "APPENDIX I", "CONSOLIDATED STATEMENTS OF CASH FLOWS", ...rows()),
    page(6, "APPENDIX I", "NOTES TO THE HISTORICAL FINANCIAL INFORMATION", ...rows()),
  ];
  assert.deepEqual(statementPages(pages, [ch("accountants", 1, 6)]).map((p) => p.n), [2, 3, 5]);
});

test("a group and a company printed side by side under one heading count", () => {
  const pages = [page(1, "APPENDIX I", "STATEMENTS OF FINANCIAL POSITION", "The Group  The Company", ...rows()), page(2, "APPENDIX I", "1. General information", ...rows())];
  assert.deepEqual(statementPages(pages, [ch("accountants", 1, 2)]).map((p) => p.n), [1]);
});

test("revenue tables are found in every wording, and each topic keeps its place", () => {
  const total = "Total  2,026,120  100.0  2,561,117  100.0";
  const pages = [
    page(1, "The following table sets forth our revenue breakdown by business line for the periods indicated:", total),
    page(2, "The following table sets forth our revenue by city tier:", total),
    page(3, "The following table sets forth a breakdown of our revenue by geographical region:", total),
    page(4, "Our five largest customers accounted for 36.4%, 35.1% and 33.0% of our total revenue."),
    page(5, "Purchases from our five largest suppliers accounted for 47.5% of our total purchases."),
    page(6, "Our employees enjoy a canteen."),
    ...Array.from({ length: 9 }, (_, i) => page(7 + i, "a breakdown of our revenue by product type", total)),
  ];
  const got = pick("revenue", pages, [ch("business", 1, 15)]).pages.map((p) => p.n);
  for (const n of [1, 2, 3, 4, 5]) assert.ok(got.includes(n), `page ${n}`);
  assert.ok(!got.includes(6));
});

test("over budget, the least relevant pages go and the order stays", () => {
  const filler = Array.from({ length: 60 }, () => "words about the industry in general and nothing else at all ".repeat(2));
  const pages = Array.from({ length: 30 }, (_, i) => page(i + 1, i === 25 ? "Company A ranks first with a market share of 20.1%, ahead of its competitors" : "Overview", ...filler));
  const p = pick("market", pages, [ch("industry", 1, 30)]);
  assert.ok(p.dropped > 0 && p.chars <= 120_000);
  assert.ok(p.pages.some((x) => x.n === 26));
  assert.deepEqual(p.pages.map((x) => x.n), p.pages.map((x) => x.n).sort((a, b) => a - b));
});
