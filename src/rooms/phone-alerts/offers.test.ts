// Tests for the activity levels: the level is the highest of Tony's numbers reached.
import { test } from "node:test";
import assert from "node:assert/strict";
import { LEVELS, levelFor, levelWords } from "./offers.tsx";

test("people on the site map to Tony's levels", () => {
  assert.deepEqual(LEVELS, [1, 2, 5, 10, 20, 40, 80, 100, 120]);
  assert.equal(levelFor(0), 0);
  assert.equal(levelFor(1), 1);
  assert.equal(levelFor(4), 2);
  assert.equal(levelFor(39), 20);
  assert.equal(levelFor(119), 100);
  assert.equal(levelFor(500), 120);
  assert.equal(levelWords(0), "No one on the site.");
  assert.equal(levelWords(1), "Someone is on the site.");
  assert.equal(levelWords(40), "40 or more people on the site at the same moment.");
});
