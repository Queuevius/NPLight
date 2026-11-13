// Tests for record IDs and the web addresses that point at them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isId, makeRef, newId, parseRefUrl, refUrl } from "./offers.ts";

const ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";

test("newId gives 26 random characters from the shared alphabet", () => {
  const id = newId();
  assert.equal(id.length, 26);
  for (const ch of id) assert.ok(ALPHABET.includes(ch));
  assert.notEqual(id, newId());
});

test("isId accepts only the exact ID shape", () => {
  assert.equal(isId(newId()), true);
  assert.equal(isId(ALPHABET.slice(0, 26)), true);
  assert.equal(isId("abcdefghjkmnpqrstvwxyz01234"), false);
  assert.equal(isId("abcdefghjkmnpqrstvwxyz0123456"), false);
  assert.equal(isId("abcdefghjkmnpqrstvwxyz01234i"), false);
  assert.equal(isId(""), false);
});

test("makeRef keeps a clean origin and rejects bad homes or IDs", () => {
  const id = newId();
  assert.deepEqual(makeRef("https://needpedia.org/", id), { id, home: "https://needpedia.org" });
  assert.deepEqual(makeRef("http://needpedia.org/", id), { id, home: "http://needpedia.org" });
  assert.throws(() => makeRef("https://needpedia.org/path", id));
  assert.throws(() => makeRef("https://needpedia.org/?a=1", id));
  assert.throws(() => makeRef("https://needpedia.org/#x", id));
  assert.throws(() => makeRef("https://user:pass@needpedia.org", id));
  assert.throws(() => makeRef("ftp://needpedia.org", id));
  assert.throws(() => makeRef("needpedia.org", id));
  assert.throws(() => makeRef("https://needpedia.org", "bad"));
});

test("refUrl and parseRefUrl reverse each other", () => {
  const ref = makeRef("https://needpedia.org", newId());
  const url = refUrl(ref);
  assert.equal(url, `https://needpedia.org/r/${ref.id}`);
  assert.deepEqual(parseRefUrl(url), ref);
  assert.equal(parseRefUrl("https://needpedia.org/r/not-an-id"), null);
  assert.equal(parseRefUrl("http://needpedia.org/r/" + newId() + "/extra"), null);
  assert.equal(parseRefUrl("https://needpedia.org/r/" + newId() + "?q=1"), null);
  assert.equal(parseRefUrl("https://needpedia.org/r/" + newId() + "#x"), null);
  assert.equal(parseRefUrl("https://user:pass@needpedia.org/r/" + newId()), null);
  assert.equal(parseRefUrl("not a url"), null);
});
