// Tests for the event hub that need no database: which kinds are allowed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isKind, MAX_KIND } from "./offers.ts";

test("kinds are a room key, a dot, and what happened", () => {
  assert.equal(isKind("posts.created"), true);
  assert.equal(isKind("admin-record.added"), true);
  assert.equal(isKind("posts"), false);
  assert.equal(isKind("Posts.created"), false);
  assert.equal(isKind("posts.created.again"), false);
  assert.equal(isKind(`a.${"b".repeat(MAX_KIND)}`), false);
});
