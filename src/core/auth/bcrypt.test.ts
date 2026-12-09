// Tests for checking passwords copied from the old site, against answers other programs give.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isOldSiteHash, verifyOldSitePassword } from "./bcrypt.ts";
import { verifyPassword } from "./offers.ts";

const KNOWN: [string, string][] = [
  ["U*U", "$2a$05$CCCCCCCCCCCCCCCCCCCCC.E" + "5YPO9kmyuRGyh0XouQYb4YMJKvyOeW"],
  ["U*U*", "$2a$05$CCCCCCCCCCCCCCCCCCCCC.V" + "GOzA784oUp/Z0DY336zx7pLYAy0lwK"],
  ["", "$2a$06$DCq7YPn5Rq63x1Lad4cll.T" + "V4S6ytwfsfvkgY8jIucDrjc8deX1s."],
  ["old site pass 7", "$2a$04$omjG/Ajy2N4yoBHzSsrLDOo" + "chmmNONkDhvX/cavMJhawid3TUZOES"],
];

test("old-site passwords match the answers other programs give", () => {
  for (const [password, hash] of KNOWN) {
    assert.equal(isOldSiteHash(hash), true);
    assert.equal(verifyOldSitePassword(password, hash), true);
    assert.equal(verifyOldSitePassword(password + "x", hash), false);
  }
});

test("verifyPassword accepts old-site passwords and refuses junk", async () => {
  const [password, hash] = KNOWN[3] ?? ["", ""];
  assert.equal(await verifyPassword(password, hash), true);
  assert.equal(await verifyPassword("wrong", hash), false);
  assert.equal(
    verifyOldSitePassword("x", "$2a$99$CCCCCCCCCCCCCCCCCCCCC.E5YPO9kmyuRGyh0XouQYb4YMJKvyOeW"),
    false,
  );
  assert.equal(isOldSiteHash("imported: sign in by email link"), false);
});
