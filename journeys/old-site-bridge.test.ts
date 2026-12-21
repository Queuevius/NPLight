// The bridge to the old Needpedia (o.needpedia.org): the old server's program reports public
// posts and comments with its key; they show here as posts of another instance, with the old
// numbers, and the fediverse sees them through the group account @o.needpedia.org.
import { test } from "node:test";
import assert from "node:assert/strict";
import { startRig } from "../tools/rig.ts";
import { openDatabase } from "../src/core/db/offers.ts";

const olga = { id: 7001, uuid: "old-uuid-7001", name: "Old Olga" };
const at = "2026-11-04T03:45:16Z";
const subject = {
  id: 9001,
  post_type: "subject",
  title: "Clean water",
  html: "<div>Water for <strong>everyone</strong></div>",
  created_at: at,
  updated_at: at,
  deleted_at: null,
  private: false,
  user: olga,
};

async function report(base: string, body: object) {
  const r = await fetch(`${base}/bridge/old-site`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: r.status, json: (await r.json()) as Record<string, unknown> };
}

const fedi = { headers: { accept: "application/activity+json" } };

test("the old site's posts come through the bridge", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    // A wrong key is turned away (asking makes the key, kept for the old server's program).
    assert.equal((await report(base, { key: "wrong", posts: [subject] })).status, 403);
    const keys = await db.sql<
      { value: string }[]
    >`select value from bridge_state where name = 'key'`;
    const key = keys[0]?.value ?? "";
    assert.ok(key);

    const first = await report(base, {
      key,
      posts: [
        { ...subject, id: 9002, post_type: "problem", title: "Dry wells", subject_id: 9001 },
        subject,
        { ...subject, id: 9003, title: "Private plan", private: true },
      ],
      comments: [{ id: 8001, post_id: 9001, body: "Count me in", created_at: at, user: olga }],
    });
    assert.equal(first.status, 200);
    assert.equal(first.json["new"], 2);
    assert.equal(first.json["comments"], 1);

    // Shown here with its old number, marked as from the other instance.
    let page = await (await fetch(`${base}/posts/9001`)).text();
    assert.match(page, /Clean water/);
    assert.match(page, /Needpedia Original<\/a>, another/);
    assert.match(page, /Count me in/);
    assert.match(await (await fetch(`${base}/posts/9002`)).text(), /Dry wells/);
    assert.doesNotMatch(await (await fetch(`${base}/posts/9003`)).text(), /Private plan/);

    // The fediverse finds the group and reads its posts, titles and all.
    const host = new URL(base).host;
    const finger = await fetch(
      `${base}/.well-known/webfinger?resource=acct:o.needpedia.org@${host}`,
    );
    assert.equal(finger.status, 200);
    const group = (await (await fetch(`${base}/users/o.needpedia.org`, fedi)).json()) as {
      type: string;
      outbox: string;
      publicKey?: { publicKeyPem?: string };
    };
    assert.equal(group.type, "Group");
    assert.ok(group.publicKey?.publicKeyPem);
    const outbox = JSON.stringify(await (await fetch(group.outbox, fedi)).json());
    assert.match(outbox, /Clean water/);
    assert.match(outbox, /"Page"/);
    assert.doesNotMatch(outbox, /Private plan/);

    // A change at home shows here; a deletion at home takes it away.
    const later = "2026-12-14T10:00:00Z";
    const changed = await report(base, {
      key,
      posts: [{ ...subject, title: "Clean water for all", updated_at: later }],
    });
    assert.equal(changed.json["changed"], 1);
    page = await (await fetch(`${base}/posts/9001`)).text();
    assert.match(page, /Clean water for all/);
    await report(base, { key, posts: [{ ...subject, deleted_at: later, updated_at: later }] });
    assert.doesNotMatch(await (await fetch(`${base}/posts/9001`)).text(), /Clean water for all/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
