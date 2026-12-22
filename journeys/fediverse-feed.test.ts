// Uses the Fediverse Feed the way a person would on the old site: copy A's person follows copy
// B's person, copy B's person posts (sent here signed, as a real server sends it), and the
// post shows in the feed with its tags; searching, a post nobody follows, and Delete.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { connectCopies, startRig } from "../tools/rig.ts";

type Person = { jar: Map<string, string> };

function cookie(p: Person): string {
  return [...p.jar].map(([k, v]) => `${k}=${v}`).join("; ");
}

function keep(p: Person, r: Response): void {
  for (const line of r.headers.getSetCookie()) {
    const [pair] = line.split(";");
    const at = (pair ?? "").indexOf("=");
    if (at > 0) p.jar.set((pair ?? "").slice(0, at), (pair ?? "").slice(at + 1));
  }
}

async function send(base: string, p: Person, path: string, form: Record<string, string>) {
  const r = await fetch(base + path, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded", cookie: cookie(p) },
    body: new URLSearchParams(form).toString(),
  });
  keep(p, r);
  return r.headers.get("location") ?? "";
}

async function open(base: string, p: Person, path: string): Promise<string> {
  const r = await fetch(base + path, { headers: { cookie: cookie(p) } });
  return r.text();
}

async function join(base: string, name: string): Promise<Person> {
  const p: Person = { jar: new Map() };
  await send(base, p, "/accounts/sign-up", {
    name,
    email: `${name}@example.org`,
    password: `Aa1!${randomBytes(18).toString("base64url")}`,
  });
  return p;
}

import { createFederation, MemoryKvStore, importJwk } from "@fedify/fedify";
import { Create, Delete, Note, Person as Actor } from "@fedify/fedify/vocab";
import { openDatabase } from "../src/core/db/offers.ts";

// Sends ACTIVITY to anna's inbox on copy A, signed with the key of NAME on copy B.
async function sendAs(b: string, bDb: string, name: string, a: string, activity: Create | Delete) {
  const db = openDatabase(bDb);
  try {
    const row = (
      await db.sql<{ rsa_private: JsonWebKey }[]>`
        select rsa_private from core_federation_keys where name = ${name}`
    )[0];
    assert.ok(row !== undefined, "copy B made keys");
    const actor = (await (
      await fetch(`${b}/users/${name}`, { headers: { accept: "application/activity+json" } })
    ).json()) as { publicKey: { id: string } };
    const fed = createFederation<void>({
      kv: new MemoryKvStore(),
      origin: b,
      allowPrivateAddress: true,
    });
    const ctx = fed.createContext(new URL(b), undefined);
    const privateKey = await importJwk(row.rsa_private, "private");
    const to = new Actor({
      id: new URL(`${a}/users/anna`),
      inbox: new URL(`${a}/users/anna/inbox`),
    });
    await ctx.sendActivity([{ privateKey, keyId: new URL(actor.publicKey.id) }], to, activity, {
      immediate: true,
    });
  } finally {
    await db.close();
  }
}

function note(b: string, name: string, n: number, html: string): Note {
  return new Note({
    id: new URL(`${b}/users/${name}/notes/${n}`),
    attribution: new URL(`${b}/users/${name}`),
    content: html,
    url: new URL(`${b}/users/${name}/notes/${n}`),
  });
}

test("the Fediverse Feed works like the old site's", async () => {
  const rig = await startRig();
  await connectCopies(rig);
  const a = rig.a.url;
  const b = rig.b.url;
  const bHost = new URL(b).host;
  try {
    const visitor = await fetch(`${a}/fediverse/feed`, { redirect: "manual" });
    assert.match(visitor.headers.get("location") ?? "", /^\/accounts\/sign-in\?note=/);

    const anna = await join(a, "anna");
    await join(b, "bob");
    await join(b, "cara");
    let page = await open(a, anna, "/fediverse/feed");
    assert.match(page, /Fediverse Feed/);
    assert.match(page, /Posts from the Fediverse \(ActivityPub network\)/);
    assert.match(page, /No posts from the Fediverse yet\./);

    await send(a, anna, "/fediverse", { account: `bob@${bHost}` });
    page = await open(a, anna, "/fediverse");
    assert.match(page, /pill-active">Active</, "copy B said yes");
    // cara is followed by nobody on copy A; make her keys by looking her up once.
    await fetch(`${b}/users/cara`, { headers: { accept: "application/activity+json" } });

    const bob = `${b}/users/bob`;
    const post = note(b, "bob", 1, "<p>Rivers need help #water <script>bad()</script></p>");
    await sendAs(
      b,
      rig.b.databaseUrl,
      "bob",
      a,
      new Create({
        id: new URL(`${bob}/notes/1/create`),
        actor: new URL(bob),
        object: post,
      }),
    );
    const cara = `${b}/users/cara`;
    await sendAs(
      b,
      rig.b.databaseUrl,
      "cara",
      a,
      new Create({
        id: new URL(`${cara}/notes/2/create`),
        actor: new URL(cara),
        object: note(b, "cara", 2, "<p>Nobody here follows cara</p>"),
      }),
    );

    page = await open(a, anna, "/fediverse/feed");
    assert.match(page, /Subject: Post from Fediverse/);
    assert.match(page, /Author: <strong>@bob<\/strong>/);
    assert.match(page, /\d\d-\d\d-\d{4}/);
    assert.match(page, /Rivers need help #water/);
    assert.doesNotMatch(page, /bad\(\)/, "scripts are cleaned out");
    assert.doesNotMatch(page, /Nobody here follows cara/);
    assert.match(page, /href="\/fediverse\/feed\?search=%23water"/);

    page = await open(a, anna, "/fediverse/feed?search=%23water");
    assert.match(page, /Following Search: #water/);
    assert.match(page, /\(1 results\)/);
    page = await open(a, anna, "/fediverse/feed?search=%40bob");
    assert.match(page, /Rivers need help/);
    page = await open(a, anna, "/fediverse/feed?search=volcano");
    assert.match(page, /\(No results\)/);
    assert.match(page, /No posts match your search criteria/);

    await sendAs(
      b,
      rig.b.databaseUrl,
      "bob",
      a,
      new Delete({
        id: new URL(`${bob}/notes/1/delete`),
        actor: new URL(bob),
        object: new URL(`${bob}/notes/1`),
      }),
    );
    page = await open(a, anna, "/fediverse/feed");
    assert.match(page, /No posts from the Fediverse yet\./, "a deleted post goes");
  } finally {
    await rig.stop();
  }
});
