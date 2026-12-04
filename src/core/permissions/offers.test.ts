// Tests built from the who-can-do-what table (rules 1 and 16).
// Every line: the right person is let in and every wrong person is refused.
import { test } from "node:test";
import assert from "node:assert/strict";
import { TABLE } from "./table.ts";
import {
  allowed,
  actorOf,
  levelOf,
  mayPass,
  rightPerson,
  ruleFor,
  setLevel,
  wrongPeople,
  type Actor,
  type Receiver,
} from "./offers.ts";
import { Hono } from "hono";
import { openDatabase, migrate, type Database } from "../db/offers.ts";
import { newId } from "../ids/offers.ts";

const ACTIONS = Object.keys(TABLE);

test("the table holds at least the named actions and nothing odd", () => {
  assert.ok(ACTIONS.includes("accounts.sign-up"));
  assert.ok(ACTIONS.includes("permissions.set-level"));
  assert.ok(ACTIONS.includes("posts.switch-off"));
  assert.equal(Object.isFrozen(TABLE), true);
});

test("the right person gets in on every line", () => {
  for (const action of ACTIONS) {
    const { actor, holder } = rightPerson(action);
    assert.equal(allowed(actor, action, holder), true, `${action} should allow the right person`);
  }
});

test("every wrong person is refused on every line", () => {
  for (const action of ACTIONS) {
    const list = wrongPeople(action);
    for (const w of list) {
      assert.equal(allowed(w.actor, action, w.holder), false, `${action}: ${w.why}`);
    }
  }
});

test("a line open to everyone has no wrong people", () => {
  assert.deepEqual(wrongPeople("posts.read-public"), []);
  assert.deepEqual(wrongPeople("groups.read-public"), []);
  // A line open to everyone but not to assistants still has one wrong person.
  assert.equal(wrongPeople("accounts.sign-in").length, 1);
});

test("unknown names are refused, including names every object has", () => {
  for (const name of ["toString", "__proto__", "constructor", "", "no.such.action"]) {
    assert.equal(ruleFor(name), undefined, name);
    const actor: Actor = { personId: newId(), level: "master_admin", throughAssistant: false };
    assert.equal(allowed(actor, name), false, name);
    assert.throws(() => wrongPeople(name));
    assert.throws(() => rightPerson(name));
  }
});

test("a level not in the ladder is refused even on a visitor line", () => {
  const actor = {
    personId: newId(),
    level: "wizard" as unknown as Actor["level"],
    throughAssistant: false,
  };
  assert.equal(allowed(actor, "posts.read-public"), false);
});

test("nobody signed in counts as a visitor, whatever level it claims", () => {
  const actor: Actor = { personId: null, level: "master_admin", throughAssistant: false };
  assert.equal(allowed(actor, "posts.read-public"), true);
  assert.equal(allowed(actor, "posts.create"), false);
});

test("an assistant may only do what its line allows", () => {
  const owner = newId();
  const holder = { ownerId: owner, members: [] };
  const asPerson: Actor = { personId: owner, level: "person", throughAssistant: false };
  const asAssistant: Actor = { personId: owner, level: "person", throughAssistant: true };
  assert.equal(allowed(asPerson, "posts.delete-own", holder), true);
  assert.equal(allowed(asAssistant, "posts.delete-own", holder), false);
  assert.equal(allowed(asPerson, "posts.edit-own", holder), true);
  assert.equal(allowed(asAssistant, "posts.edit-own", holder), true);
});

test("owner and member lines need the right holder", () => {
  const owner = newId();
  const member = newId();
  const holder = { ownerId: owner, members: [member] };
  const ownActor: Actor = { personId: owner, level: "person", throughAssistant: false };
  const memberActor: Actor = { personId: member, level: "person", throughAssistant: false };
  assert.equal(allowed(ownActor, "posts.edit-own", holder), true);
  assert.equal(allowed(memberActor, "posts.edit-own", holder), false);
  assert.equal(allowed(memberActor, "posts.edit-curated", holder), true);
  assert.equal(allowed(memberActor, "posts.edit-own"), false);
  assert.equal(allowed(memberActor, "posts.edit-curated"), false);
});

test("admins get no way round owner and member lines", () => {
  const owner = newId();
  const other = newId();
  const actor: Actor = { personId: other, level: "master_admin", throughAssistant: false };
  assert.equal(allowed(actor, "posts.edit-own", { ownerId: owner, members: [] }), false);
});

test("mayPass sends public items everywhere and private items only home", () => {
  const owner = newId();
  const member = newId();
  const stranger = newId();
  const priv = { visibility: "private" as const, ownerId: owner, members: [member] };
  const receivers: Receiver[] = [
    { kind: "person", personId: owner },
    { kind: "person", personId: member },
    { kind: "assistant", personId: owner },
    { kind: "assistant", personId: member },
    { kind: "person", personId: stranger },
    { kind: "person", personId: null },
    { kind: "copy", origin: "https://copy.example" },
    { kind: "partner", name: "friend" },
  ];
  assert.equal(mayPass({ visibility: "public" }, receivers[4]!), true);
  assert.equal(mayPass({ visibility: "public" }, receivers[5]!), true);
  assert.equal(mayPass(priv, receivers[0]!), true);
  assert.equal(mayPass(priv, receivers[1]!), true);
  assert.equal(mayPass(priv, receivers[2]!), true);
  assert.equal(mayPass(priv, receivers[3]!), true);
  assert.equal(mayPass(priv, receivers[4]!), false);
  assert.equal(mayPass(priv, receivers[5]!), false);
  assert.equal(mayPass(priv, receivers[6]!), false);
  assert.equal(mayPass(priv, receivers[7]!), false);
});

// Database tests: only run when a test database is given in the setting.
const dbUrl = process.env["NP_TEST_DATABASE_URL"];

async function freshDb(): Promise<Database> {
  if (dbUrl === undefined) throw new Error("No test database");
  const db = openDatabase(dbUrl);
  return db;
}

test(
  "levelOf reads the levels table and actorOf trusts sign-in only",
  { skip: dbUrl === undefined },
  async () => {
    const db = await freshDb();
    try {
      await db.sql.unsafe("drop schema public cascade");
      await db.sql.unsafe("create schema public");
      await migrate(db, process.cwd());
      const person = newId();
      await db.sql`insert into auth_logins (person_id, email, password_hash) values (${person}, ${person + "@x.test"}, ${"hash"})`;
      assert.equal(await levelOf(db, person), "person");
      assert.equal(await setLevel(db, person, "admin"), true);
      assert.equal(await levelOf(db, person), "admin");
      assert.equal(await setLevel(db, person, "person"), true);
      assert.equal(await levelOf(db, person), "person");
      assert.equal(await setLevel(db, person, "master_admin"), true);
      assert.equal(await levelOf(db, person), "master_admin");

      const app = new Hono();
      app.get("/", async (c) => {
        const actor = await actorOf(db, c);
        return c.json(actor);
      });
      const res = await app.request("/");
      assert.deepEqual(await res.json(), {
        personId: null,
        level: "visitor",
        throughAssistant: false,
      });
    } finally {
      await db.close();
    }
  },
);

test(
  "setLevel refuses bad cases and keeps the last master admin",
  { skip: dbUrl === undefined },
  async () => {
    const db = await freshDb();
    try {
      await db.sql.unsafe("drop schema public cascade");
      await db.sql.unsafe("create schema public");
      await migrate(db, process.cwd());
      const a = newId();
      const b = newId();
      await db.sql.begin(async (tx) => {
        await tx`insert into auth_logins (person_id, email, password_hash) values (${a}, ${a + "@x.test"}, ${"hash"})`;
        await tx`insert into auth_logins (person_id, email, password_hash) values (${b}, ${b + "@x.test"}, ${"hash"})`;
      });
      assert.equal(await setLevel(db, newId(), "admin"), false, "no such person");
      assert.equal(await setLevel(db, a, "visitor"), false, "visitor is not a stored level");
      assert.equal(
        await setLevel(db, a, "wizard" as unknown as "admin"),
        false,
        "a level not in the ladder",
      );
      assert.equal(await setLevel(db, a, "master_admin"), true);
      assert.equal(await setLevel(db, a, "admin"), false, "the last master admin stays");
      assert.equal(await levelOf(db, a), "master_admin");
      assert.equal(await setLevel(db, b, "master_admin"), true);
      assert.equal(await setLevel(db, a, "admin"), true, "with a second master it may step down");
      assert.equal(await levelOf(db, a), "admin");
    } finally {
      await db.close();
    }
  },
);
