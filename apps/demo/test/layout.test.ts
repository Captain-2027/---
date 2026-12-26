import { test } from "node:test";
import assert from "node:assert/strict";
import { toItems, turnOf } from "../src/core/layout.ts";

// what pdf.js gives: a run of text with its matrix. The page is 600 x 800, y grows upwards in the file and downwards on screen.
const upright = [1, 0, 0, -1, 0, 800];
const flat = (str: string, x = 60, y = 700) => ({ str, width: str.length * 5, height: 10, transform: [10, 0, 0, 10, x, y] });
const rising = (str: string, x = 60, y = 100) => ({ str, width: str.length * 5, height: 10, transform: [0, 10, -10, 0, x, y] });
const falling = (str: string, x = 60, y = 700) => ({ str, width: str.length * 5, height: 10, transform: [0, -10, 10, 0, x, y] });
const many = (f: typeof flat, n: number) => Array.from({ length: n }, () => f("twenty characters abc"));

test("a page printed sideways is turned the way its text runs", () => {
  assert.equal(turnOf([...many(rising, 20), ...many(flat, 2)], upright), 90, "text that climbs the page: a quarter turn clockwise");
  assert.equal(turnOf([...many(falling, 20), ...many(flat, 2)], upright), 270);
  assert.equal(turnOf(many(flat, 20), upright), 0);
});

test("a few upright words beside a chart do not turn the page", () => {
  assert.equal(turnOf([...many(rising, 5), ...many(flat, 1)], upright), 0, "too little text to judge by");
  assert.equal(turnOf([...many(rising, 20), ...many(flat, 25)], upright), 0, "most of the text reads normally");
});

test("after the turn a sideways row reads from left to right", () => {
  // the first cell of the row stands at the bottom of the page as printed
  const row = [rising("Breach", 100, 60), rising("Period", 100, 300), rising("Measure", 100, 600)];
  const turned = [0, 1, 1, 0, 0, 0]; // the viewport of pdf.js for a rotation of 90 degrees
  const items = toItems(row, turned);
  assert.deepEqual(items.map((i) => i.s), ["Breach", "Period", "Measure"]);
  assert.ok(items[0].x < items[1].x && items[1].x < items[2].x);
  assert.ok(items.every((i) => i.w > i.h && Math.abs(i.y - items[0].y) < 0.01), "one line, wider than high");
});
