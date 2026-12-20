// Tests for the door in (rule 3): cleaning, folding, whole-word matching, and a
// banned word refused from every source. The list tests need a test database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { openDatabase, migrate, type Database } from "../db/offers.ts";
import {
  clean,
  createDoorIn,
  findBanned,
  fold,
  MAX_POST_TEXT,
  MAX_TEXT,
  MAX_WORD,
  SOURCES,
} from "./offers.ts";

// The database tests only run when a test database is given in the setting.
const dbUrl = process.env["NP_TEST_DATABASE_URL"];
const skip = dbUrl === undefined ? "no test database" : false;
// A wide letter B, an accented b and two hidden marks, built from code points.
const WIDE_BAD = String.fromCodePoint(0xff22) + "ad";
const ACCENTED_BAD = "b" + String.fromCodePoint(0x0301) + "ad";
const ZERO_WIDTH = String.fromCodePoint(0x200b);
const LEFT_TO_RIGHT = String.fromCodePoint(0x202a);

test("clean turns every line break into one newline, and composes letters", () => {
  assert.equal(clean("a\r\nb\rc\nd"), "a\nb\nc\nd");
  assert.equal(clean("  e" + String.fromCodePoint(0x0301) + "  "), String.fromCodePoint(0xe9));
});

test("clean keeps tab and newline but removes hidden characters and trims", () => {
  assert.equal(clean("a\tb\nc"), "a\tb\nc");
  assert.equal(clean("a" + ZERO_WIDTH + "b" + LEFT_TO_RIGHT + "c"), "abc");
  assert.equal(clean("   "), "");
});

test("fold removes accents, case, wide letters, hidden marks and extra spaces", () => {
  assert.equal(fold("BaD"), "bad");
  assert.equal(fold(ACCENTED_BAD), "bad");
  assert.equal(fold(WIDE_BAD), "bad");
  assert.equal(fold("b" + ZERO_WIDTH + "ad"), "bad");
  assert.equal(fold("a    b"), "a b");
});

test("findBanned matches as a whole word or phrase, never another word", () => {
  assert.equal(findBanned("class", ["ass"]), undefined);
  assert.equal(findBanned("aBcass", ["ass"]), undefined);
  assert.equal(findBanned("you ass", ["ass"]), "ass");
  assert.equal(findBanned("cl ass", ["ass"]), "ass");
  assert.equal(findBanned("the bad word", ["bad word"]), "bad word");
});

test("findBanned matches punctuation and signs as written, never as patterns", () => {
  assert.equal(findBanned("c++ is fine", ["c++"]), "c++");
  assert.equal(findBanned("a.b", ["a.b"]), "a.b");
  assert.equal(findBanned("axb", ["a.b"]), undefined);
});

test("findBanned catches accented, wide and hidden forms", () => {
  assert.equal(findBanned(ACCENTED_BAD, ["bad"]), "bad");
  assert.equal(findBanned(WIDE_BAD, ["bad"]), "bad");
  assert.equal(findBanned("b" + ZERO_WIDTH + "ad", ["bad"]), "bad");
});

test("every source is refused the same banned word", { skip }, async () => {
  const door = await withDoor();
  try {
    await door.ban("bad");
    for (const source of SOURCES) {
      const result = await door.takeIn("BAD", source);
      assert.deepEqual(result, { ok: false, why: "banned-word", word: "bad" }, source);
    }
    assert.deepEqual(await door.takeIn("hi", "email"), { ok: false, why: "unknown-source" });
  } finally {
    await door.db.close();
  }
});

test("takeIn asks in order: source, empty, too-long, banned, ok", { skip }, async () => {
  const door = await withDoor();
  try {
    await door.ban("bad");
    assert.deepEqual(await door.takeIn("", "nope"), { ok: false, why: "unknown-source" });
    assert.deepEqual(await door.takeIn("   ", "site"), { ok: false, why: "empty" });
    assert.deepEqual(await door.takeIn("x".repeat(MAX_TEXT + 1), "site"), {
      ok: false,
      why: "too-long",
    });
    assert.deepEqual(await door.takeIn("bad", "site"), {
      ok: false,
      why: "banned-word",
      word: "bad",
    });
    assert.deepEqual(await door.takeIn("  hello  ", "site"), { ok: true, text: "hello" });
    // Posts take a much longer limit (LNP44c).
    const long = "x".repeat(MAX_TEXT + 1);
    assert.deepEqual(await door.takeIn(long, "site", MAX_POST_TEXT), { ok: true, text: long });
  } finally {
    await door.db.close();
  }
});

test("ban, unban and banned work and count at once", { skip }, async () => {
  const door = await withDoor();
  try {
    assert.equal(await door.ban(""), false, "empty word not stored");
    assert.equal(await door.ban("w".repeat(MAX_WORD + 1)), false, "too long not stored");
    assert.equal(await door.ban("BaD"), true);
    assert.equal(await door.ban("bad"), true, "banning again is fine");
    assert.deepEqual(await door.banned(), ["bad"]);
    assert.deepEqual(await door.takeIn("bad", "site"), {
      ok: false,
      why: "banned-word",
      word: "bad",
    });
    assert.equal(await door.unban("BAD"), true);
    assert.deepEqual(await door.banned(), []);
    assert.deepEqual(await door.takeIn("bad", "site"), { ok: true, text: "bad" });
    assert.equal(await door.unban("bad"), false, "nothing to remove");
  } finally {
    await door.db.close();
  }
});

// A fresh door over a clean test database.
async function withDoor(): Promise<ReturnType<typeof createDoorIn> & { db: Database }> {
  if (dbUrl === undefined) throw new Error("No test database");
  const db = openDatabase(dbUrl);
  await db.sql.unsafe("drop schema public cascade");
  await db.sql.unsafe("create schema public");
  await migrate(db, process.cwd());
  return Object.assign(createDoorIn(db), { db });
}
