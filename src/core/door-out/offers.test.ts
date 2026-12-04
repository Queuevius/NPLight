// Tests for the door out (rule 13): a private item is refused to the wrong
// person, secrets are stripped at every depth, and sending never changes the item.
import { test } from "node:test";
import assert from "node:assert/strict";
import { newId } from "../ids/offers.ts";
import type { Audience, Receiver } from "../permissions/offers.ts";
import { NEVER_OUT, out, outMany, type Outgoing } from "./offers.ts";

function item(audience: Outgoing["audience"], fields: Record<string, unknown>): Outgoing {
  return { ref: { id: newId(), home: "https://a.test" }, kind: "post", audience, fields };
}
const open = { visibility: "public" } as const;
const anyone: Receiver = { kind: "person", personId: null };

test("a public item leaves to anyone", () => {
  assert.notEqual(out(item(open, { title: "hi" }), anyone), null);
});

test("a private item is refused to the wrong person and let to its own", () => {
  const owner = newId();
  const member = newId();
  const priv: Audience = { visibility: "private", ownerId: owner, members: [member] };
  assert.equal(out(item(priv, { body: "shh" }), anyone), null, "nobody signed in");
  assert.equal(out(item(priv, { body: "shh" }), { kind: "person", personId: newId() }), null);
  assert.equal(out(item(priv, { body: "shh" }), { kind: "copy", origin: "https://b.test" }), null);
  assert.equal(out(item(priv, { body: "shh" }), { kind: "partner", name: "friend" }), null);
  assert.notEqual(out(item(priv, { body: "shh" }), { kind: "person", personId: owner }), null);
  assert.notEqual(out(item(priv, { body: "shh" }), { kind: "person", personId: member }), null);
  assert.notEqual(out(item(priv, { body: "shh" }), { kind: "assistant", personId: owner }), null);
});

test("secret field names never leave, at any depth", () => {
  const leaving = out(
    item(open, {
      title: "keep",
      password: 1,
      password_hash: 1,
      apiKey: 1,
      Email: 1,
      inner: { token: 1, keep: 2 },
      list: [{ secret: 1, keep: 3 }],
      "private-key": 1,
      audience: 1,
    }),
    anyone,
  );
  assert.deepEqual(leaving?.fields, { title: "keep", inner: { keep: 2 }, list: [{ keep: 3 }] });
});

test("every never-out name matches after lowercasing and removing - and _", () => {
  for (const name of NEVER_OUT) {
    const leaving = out(item(open, { [name.toUpperCase()]: 1, keep: 2 }), anyone);
    assert.deepEqual(leaving?.fields, { keep: 2 }, name);
    const dashed = name.replace(/hash$/, "_hash").replace(/key$/, "-key");
    assert.deepEqual(
      out(item(open, { [dashed]: 1, keep: 2 }), anyone)?.fields,
      { keep: 2 },
      dashed,
    );
  }
});

test("sending never changes the item, and the other way round", () => {
  const source = item(open, { title: "keep", inner: { password: 1, keep: 1 } });
  const before = JSON.stringify(source);
  const leaving = out(source, anyone);
  assert.equal(JSON.stringify(source), before);
  leaving!.fields["title"] = "changed";
  assert.equal(source.fields["title"], "keep");
  (leaving!.fields["inner"] as { keep: number }).keep = 99;
  assert.equal((source.fields["inner"] as { keep: number }).keep, 1);
});

test("outMany keeps only the ones that may leave, in order", () => {
  const owner = newId();
  const priv: Audience = { visibility: "private", ownerId: owner, members: [] };
  const a = item(open, {});
  const b = item(priv, {});
  const c = item(open, {});
  const left = outMany([a, b, c], { kind: "person", personId: newId() });
  assert.equal(left.length, 2);
  assert.equal(left[0]?.ref.id, a.ref.id);
  assert.equal(left[1]?.ref.id, c.ref.id);
  assert.notEqual(left[0], a);
});
