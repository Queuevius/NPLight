// The captains' counting rules, one by one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { outcome, type Answer } from "./count.ts";

const many = (host: string, answer: string, n: number): Answer[] =>
  Array.from({ length: n }, () => ({ host, answer }));
const hosts = [
  { host: "a", capts: 3 },
  { host: "b", capts: 2 },
];
const started = [...many("a", "started", 1), ...many("b", "started", 1)];

test("joining: silence lets it in after the week, more than half vetoing stops it", () => {
  assert.equal(outcome("join", "b", hosts, started, false).state, "open");
  assert.equal(outcome("join", "b", hosts, started, true).state, "yes");
  const one = [...started, ...many("a", "veto", 1)];
  assert.equal(outcome("join", "b", hosts, one, true).state, "yes", "1 of 3 is not over half");
  const two = [...started, ...many("a", "veto", 2)];
  assert.equal(outcome("join", "b", hosts, two, false).state, "no", "2 of 3 ends it at once");
  const fine = [...started, ...many("a", "fine", 2), ...many("b", "fine", 1)];
  assert.equal(outcome("join", "b", hosts, fine, false).state, "yes", "all said fine: no wait");
  const unknown = [
    { host: "a", capts: 1 },
    { host: "b", capts: null },
  ];
  assert.equal(outcome("join", "b", unknown, started, false).state, "open");
});

test("removing: only when more than half agree, and silence keeps the server", () => {
  const three = [...hosts, { host: "c", capts: 9 }];
  const ask = many("a", "started", 1);
  assert.equal(outcome("remove", "c", three, ask, true).state, "no");
  const some = [...ask, ...many("b", "agree", 2)];
  assert.equal(outcome("remove", "c", three, some, false).state, "yes", "3 of 5, c not counted");
});

test("parting: each server goes the way most of its captains choose, silence stays", () => {
  const three = [...hosts, { host: "c", capts: 1 }];
  const ask = many("a", "started", 1);
  assert.equal(outcome("part", "a", three, ask, false).state, "open");
  assert.deepEqual(outcome("part", "a", three, ask, true), { state: "yes", going: ["a"] });
  const c = [...ask, ...many("c", "with", 1), ...many("b", "with", 1)];
  assert.deepEqual(outcome("part", "a", three, c, true).going, ["a", "c"], "1 of 2 is not enough");
  const no = [...ask, ...many("a", "stay", 2)];
  assert.equal(outcome("part", "a", three, no, false).state, "no", "its own captains say stay");
  const alone = [
    { host: "a", capts: 1 },
    { host: "b", capts: null },
  ];
  assert.equal(outcome("part", "a", alone, ask, false).state, "yes", "two servers: at once");
});
