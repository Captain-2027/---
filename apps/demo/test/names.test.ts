import { test } from "node:test";
import assert from "node:assert/strict";
import { readNames, namesOn, zhName } from "../src/core/names.ts";
import { simplified } from "../src/core/simplified.ts";
import type { Page } from "../src/core/types.ts";

const page = (n: number, ...lines: string[]): Page => ({ n, label: String(n), w: 600, h: 800, items: lines.map((s, i) => ({ s, x: 50, y: 60 + i * 14, w: s.length * 5, h: 10 })) });

const filing = [
  page(1, "“Mr. Zhu” Mr. Zhu Zhaojiang (竺兆江), an executive Director", "“Hisense Finance” Hisense Finance Co., Ltd. (海信集團", "財務有限公司), a company established in the PRC"),
  page(2, "Beijing Chuanjiali Enterprise Management Partnership (Limited Partnership) (北京傳佳力企業管理合夥企業(有限合夥))"),
  page(3, "the Foreign Investment Law of the PRC (《中華人民共和國外商投資法》) and the Company Law (公司法)"),
  page(4, "HOSIN HK", "HOSIN Global (HK) Electronics Co., Limited (宏芯宇電子有限公司) is a company"),
  page(5, "Software Communications Co., Ltd. No. 4873044 (傳音通訊鎖屏密碼重置手機軟件)"),
];
const chapters = [{ key: "definitions" as const, title: "Definitions", from: 1, to: 4 }, { key: "statutory" as const, title: "Appendix IV", from: 5, to: 5 }];

test("names printed in both languages are read, laws and appendix tables are not", () => {
  const n = readNames(filing, chapters);
  assert.deepEqual(n.map((x) => [x.en, x.zh]), [
    ["Mr. Zhu Zhaojiang", "竺兆江"],
    ["Hisense Finance Co., Ltd.", "海信集團財務有限公司"],
    ["Beijing Chuanjiali Enterprise Management Partnership (Limited Partnership)", "北京傳佳力企業管理合夥企業(有限合夥)"],
    ["HOSIN HK HOSIN Global (HK) Electronics Co., Limited", "宏芯宇電子有限公司"],
  ]);
  assert.equal(zhName(n, "HOSIN Global (HK) Electronics Co., Limited"), "宏芯宇電子有限公司");
  assert.equal(zhName(n, "GIC Private Limited"), null);
  assert.deepEqual(namesOn(n, [page(9, "Mr. Zhu holds shares through his company")]).map((x) => x.zh), ["竺兆江"]);
});

test("Traditional names become Simplified, 乾 stays", () => {
  assert.equal(simplified("廣東粵財信託有限公司"), "广东粤财信托有限公司");
  assert.equal(simplified("乾元"), "乾元");
});
