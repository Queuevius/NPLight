// Tests for receptionists (LNP38): what's kept out of what it's told, its marks, today's allowance.
import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  RECEPTION_DAILY,
  hidden,
  leftToday,
  marksIn,
  readsIn,
  receptionSystem,
  sheetLinks,
} from "./reception.tsx";

test("passwords, keys and long codes never reach a receptionist", () => {
  const out = hidden(
    "I like boats\nmy password is hunter2\nkey sk-or-v1-abcdefghijklmnop here\n" +
      "code abcdefghijklmnopqrstuvwxyz0123456789 done",
  );
  assert.match(out, /I like boats/);
  assert.doesNotMatch(out, /hunter2/);
  assert.doesNotMatch(out, /abcdefghijklmnop/);
  assert.match(out, /a key: left out/);
  assert.match(out, /a long code: left out/);
});

test("a receptionist's marks become messages and warnings, not shown words", () => {
  const m = marksIn(
    "Thanks!\n[[message-for-owner: Bo wants to help, bo@example.org]]\n[[suspicious: fishing]]",
  );
  assert.deepEqual(m.messages, ["Bo wants to help, bo@example.org"]);
  assert.deepEqual(m.warnings, ["fishing"]);
  assert.equal(m.shown, "Thanks!");
});

test("its instructions carry the sheet, the safety rules first, and what the BCB knows", () => {
  const s = receptionSystem("Ana", "Share my boat work.", "Bo", "Owner: I like boats");
  assert.ok(s.indexOf("Safety rules") < s.indexOf("Share my boat work."));
  assert.match(s, /Owner: I like boats/);
  assert.match(receptionSystem("Ana", "", "Bo", ""), /None written/);
});

test("people are told when today's free questions run low, and when they're gone", () => {
  assert.equal(leftToday(0), "");
  assert.match(leftToday(RECEPTION_DAILY - 10), /running low/);
  assert.match(leftToday(RECEPTION_DAILY), /all of today/);
});

test("it asks to read posts and links by number or address, at most four at once", () => {
  assert.deepEqual(readsIn("[[read: P2]]\n[[ read : L1 ]]\n[[read: P2]]"), ["P2", "L1"]);
  assert.equal(readsIn("[[read: P1]][[read: P2]][[read: P3]][[read: P4]][[read: P5]]").length, 4);
  assert.deepEqual(sheetLinks("See https://a.test/x, and https://b.test/y."), [
    "https://a.test/x",
    "https://b.test/y",
  ]);
  assert.match(
    receptionSystem("Ana", "", "Bo", "", false, "Their public posts: none yet."),
    /none yet/,
  );
});
