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

test("a name ends where the one before it is complete", () => {
  const n = readNames([page(1, "‘‘Media Co.’’ Yangzhou Broadcasting Network Media Co., Ltd. (揚州廣電報網傳媒有限公司)"), page(2, "a group of Yangzhou Media Co. and Yangzhou Jingqu Media Center (揚州景區融媒體中心)"),
    page(3, "‘‘Garden’’ ‘‘Yangzhou Garden Co., Ltd. (揚州園林有限公司)"), page(4, "Bank of China and Hong Kong Trust Co., Ltd. (中港信託有限公司)"),
    page(5, "(“Qingdao Cowin”) and Wuxi Cowin Venture Capital Partnership (無錫同創創業投資合夥企業)"), page(6, "Shenzhen Capital Group Co., Ltd. (“SCGC”) (深圳市創新投資集團有限公司)")], []);
  assert.deepEqual(n.map((x) => x.en), ["Yangzhou Broadcasting Network Media Co., Ltd.", "Yangzhou Jingqu Media Center", "Yangzhou Garden Co., Ltd.", "Bank of China and Hong Kong Trust Co., Ltd.", "Wuxi Cowin Venture Capital Partnership", "Shenzhen Capital Group Co., Ltd."]);
});

test("a director printed without a title is known by the surname further on", () => {
  const n = readNames([page(1, "Sum Kwong Yip Derek (岑廣業), aged 63, is the Chairman.", "Young Chun Man Kenneth (楊俊文) (formerly Young Man), aged 60", "Po Chai Pills (保濟丸) are sold widely")], []);
  assert.deepEqual(n.map((x) => [x.en, x.zh]), [["Sum Kwong Yip Derek", "岑廣業"], ["Young Chun Man Kenneth", "楊俊文"]]);
  assert.equal(zhName(n, "Mr. Sum Kwong Yip Derek"), "岑廣業");
  assert.deepEqual(namesOn(n, [page(2, "Mr. Sum has directed the group since 2007")]).map((x) => x.zh), ["岑廣業"]);
  assert.deepEqual(namesOn(n, [page(3, "the sum of all parts")]), []);
});

test("names in a table are read cell by cell", () => {
  const cell = (y: number, left: string, right: string) => [{ s: left, x: 50, y, w: left.length * 5, h: 10 }, { s: right, x: 330, y, w: right.length * 5, h: 10 }];
  const table: Page = { n: 7, label: "7", w: 600, h: 800, items: [
    ...cell(100, "Name", "Connected relationship"),
    ...cell(130, "Guangdong Miyuan Enterprise Management", "Miyuan is held as to 95% by Ms. Yang Yu (楊"),
    ...cell(144, "Co., Ltd. (廣東覓元企業管理有限公司)", "煜), the spouse of Mr. Yuan"),
    ...cell(174, "Foshan Heshun Food Engineering Co., Ltd.", "Heshun is held as to 33% by Miyuan"),
    ...cell(188, "(佛山市合順食品機械有限公司)", "and is therefore connected"),
  ] };
  assert.deepEqual(readNames([table], []).map((x) => [x.en, x.zh]), [
    ["Guangdong Miyuan Enterprise Management Co., Ltd.", "廣東覓元企業管理有限公司"],
    ["Foshan Heshun Food Engineering Co., Ltd.", "佛山市合順食品機械有限公司"],
    ["Ms. Yang Yu", "楊煜"],
  ]);
});

test("Traditional names become Simplified, 乾 stays", () => {
  assert.equal(simplified("廣東粵財信託有限公司"), "广东粤财信托有限公司");
  assert.equal(simplified("乾元"), "乾元");
});
