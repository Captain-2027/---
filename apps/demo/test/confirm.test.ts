import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "../src/app/confirm.ts";

test("an answer kept in this browser goes over the shared one and says so", () => {
  const shared = { a: { v: "yes" as const }, b: { v: "no" as const, id: "INV-0201" } };
  assert.deepEqual(join(shared, {}), shared);
  assert.deepEqual(join(shared, { c: { v: "yes" } }), { ...shared, c: { v: "yes", here: true } });
  assert.deepEqual(join(shared, { a: { v: "no", id: "INV-0202" } }).a, { v: "no", id: "INV-0202", here: true });
  assert.deepEqual(join(shared, { a: null }), { b: shared.b });
});

test("an ID that a shared answer has given out is not used twice, and broken entries are left out", () => {
  const shared = { b: { v: "no" as const, id: "INV-0201" } };
  assert.deepEqual(join(shared, { a: { v: "no", id: "INV-0201" } }), shared);
  assert.deepEqual(join(shared, { a: { v: "maybe" }, c: "yes", d: { v: "no", id: "<b>" } } as any), shared);
});
