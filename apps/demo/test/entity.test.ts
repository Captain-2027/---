import { test } from "node:test";
import assert from "node:assert/strict";
import { entityKey, brand, match, nextId, type Investor } from "../src/core/entity.ts";
import { splitAnswer } from "../src/core/search.ts";

const inv = (id: string, name: string, group: string | null = null): Investor => ({ id, name, also: [], group, seen: [] });

test("spelling variants of one legal name share a key", () => {
  assert.equal(entityKey("E Fund Management (Hong Kong) Co., Limited"), entityKey("E Fund Management (Hong Kong) Co., Ltd."));
  assert.equal(entityKey("China Universal Asset Management (Hong Kong) Company Limited"), entityKey("China Universal Asset Management (HK) Co., Ltd"));
  assert.equal(entityKey("TURQUOISE HIME, L.P."), entityKey("Turquoise Hime LP"));
  assert.equal(entityKey("Mr. Yang Quanhai"), entityKey("Yang Quanhai"));
});

test("a parent and its Hong Kong arm stay two entities, and are suggested as one group", () => {
  const index = [inv("INV-0001", "E Fund Management Co., Ltd.", "E Fund"), inv("INV-0002", "CPE Redwood Investment Limited")];
  const m = match("E Fund Management (Hong Kong) Co., Limited", "E Fund", index);
  assert.equal(m.same, null);
  assert.deepEqual(m.maybe.map((x) => x.id), ["INV-0001"]);
  assert.deepEqual(match("CPE Bodhi Investment Limited", null, index).maybe.map((x) => x.id), ["INV-0002"]);
});

test("the same printed Chinese legal name is the same entity, a short name is not", () => {
  const index = [{ ...inv("INV-0001", "Guangdong Yuecai Trust Co., Ltd."), zh: "广东粤财信托有限公司" }];
  assert.equal(match("Guangdong Finance Trust Co., Ltd.", null, index, "广东粤财信托有限公司").same?.id, "INV-0001");
  assert.equal(match("Guangdong Finance Trust Co., Ltd.", null, index).same, null);
  assert.equal(match("Yuecai", null, [{ ...inv("INV-0001", "Yue Cai Group"), zh: "粤财" }], "粤财").same, null);
});

test("common words do not make a group", () => {
  assert.equal(brand("Hong Kong Technology Innovation Pioneer One Investment Limited"), null);
  assert.equal(brand("China Securities (International) Investment Company Limited"), null);
  assert.equal(brand("CPE Bodhi Investment Limited"), "cpe");
  assert.equal(brand("E Fund Management Co., Ltd."), "e fund");
});

test("the next ID follows the highest one", () => {
  assert.equal(nextId([{ id: "INV-0009" }, { id: "INV-0137" }]), "INV-0138");
  assert.equal(nextId([]), "INV-0001");
});

test("a streamed answer splits into text and references", () => {
  const t = 'Top five took 71.8% [1].\n---\n[{"n": 1, "p": 169, "q": "our five largest customers"}]';
  assert.deepEqual(splitAnswer(t), { answer: "Top five took 71.8% [1].", refs: [{ n: 1, p: 169, q: "our five largest customers" }] });
  assert.deepEqual(splitAnswer("half an ans").refs, []);
  assert.deepEqual(splitAnswer('done [1]\n---\n[{"n": 1, "p"').refs, []);
});
