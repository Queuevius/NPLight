// Tests for the federation piece. The ones that need keys or the library's cache need a test
// database, given in the setting NP_TEST_DATABASE_URL.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Hono } from "hono";
import { openDatabase, migrate } from "../db/offers.ts";
import { BLANK_SLOTS, createFediverse, NAME, sheet } from "./offers.ts";

const dbUrl = process.env["NP_TEST_DATABASE_URL"];
const skip = dbUrl === undefined ? "no test database" : false;

test("the sheet has ten blank slots and each call gives a fresh copy", () => {
  assert.equal(BLANK_SLOTS.length, 10);
  const one = sheet();
  one["@context"]["x1"] = "taken";
  assert.equal(sheet()["@context"]["x1"], "np:x1");
});

test("only plain account names are allowed", () => {
  assert.equal(NAME.test("kofi_2"), true);
  for (const bad of ["Kofi", "a-b", "", "a".repeat(31)]) assert.equal(NAME.test(bad), false, bad);
});

test("a known person has an actor with a public key, and others pass on", { skip }, async () => {
  const db = openDatabase(dbUrl ?? "");
  try {
    await migrate(db, process.cwd());
    const fv = createFediverse(db, {
      origin: "https://np.example",
      findPerson: (n) => (n === "kofi" ? { name: "kofi", displayName: "Kofi" } : null),
    });
    const app = new Hono();
    app.use(fv.middleware);
    app.get("/health", (c) => c.text("ok"));
    const res = await app.request("https://np.example/users/kofi", {
      headers: { accept: "application/activity+json" },
    });
    const actor = (await res.json()) as { publicKey?: { publicKeyPem?: string } };
    assert.ok(actor.publicKey?.publicKeyPem);
    assert.equal(await (await app.request("https://np.example/health")).text(), "ok");
  } finally {
    await db.close();
  }
});
