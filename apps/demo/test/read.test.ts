import { test } from "node:test";
import assert from "node:assert/strict";
import { inChinese } from "../src/core/read.ts";

test("the Chinese version of a filing is told from the English one", () => {
  assert.ok(inChinese(["封面", "重要提示", "預期時間表", "附錄一 會計師報告", "概要"]));
  assert.ok(!inChinese(["COVER", "IMPORTANT", "EXPECTED TIMETABLE", "SUMMARY"]));
  // Chinese names stand in every English version
  assert.ok(!inChinese(["Shenzhen Transsion Holdings Co., Ltd. 深圳傳音控股股份有限公司", "DEFINITIONS “Guangzhou Tech” 廣州技術有限公司", "13"]));
  assert.ok(!inChinese([]));
});
