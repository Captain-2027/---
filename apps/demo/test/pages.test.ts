import assert from "node:assert/strict";
import test from "node:test";
import { beside } from "../src/app/doc.ts";

test("a whole filing turns page by page and stops at its ends", () => {
  assert.equal(beside(1, 1, 3), 2);
  assert.equal(beside(1, -1, 3), undefined);
  assert.equal(beside(3, 1, 3), undefined);
});
test("a copy with a part of the pages turns to the nearest one it has, also from a page it lacks", () => {
  const only = [1, 9, 14, 230];
  assert.equal(beside(9, 1, 300, only), 14);
  assert.equal(beside(9, -1, 300, only), 1);
  assert.equal(beside(100, 1, 300, only), 230);
  assert.equal(beside(100, -1, 300, only), 14);
  assert.equal(beside(230, 1, 300, only), undefined);
});
