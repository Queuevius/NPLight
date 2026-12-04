// Tests for the admin record that need no database: the fingerprint.
import { test } from "node:test";
import assert from "node:assert/strict";
import { newId } from "../ids/offers.ts";
import { ACTIONS, fingerprintOf } from "./offers.ts";

const base = {
  id: newId(),
  prev: "",
  personId: newId(),
  level: "admin" as const,
  throughAssistant: false,
  action: ACTIONS.loginAsUser,
  target: null,
  note: "",
  at: new Date("2027-01-01T00:00:00.000Z"),
};

test("the fingerprint is SHA-256 hex and changes with every field", () => {
  const f = fingerprintOf(base);
  assert.match(f, /^[0-9a-f]{64}$/);
  assert.equal(fingerprintOf({ ...base }), f);
  assert.notEqual(fingerprintOf({ ...base, note: "x" }), f);
  assert.notEqual(fingerprintOf({ ...base, prev: "a" }), f);
  assert.notEqual(fingerprintOf({ ...base, throughAssistant: true }), f);
  assert.notEqual(fingerprintOf({ ...base, at: new Date(base.at.getTime() + 1) }), f);
});
