// Uses the old friend-finding pages the way people would: Find a friend (/chat), Search
// results, Your Connections (everyone, 12 a page, its search box going nowhere as on the old
// site), the connection request form (/connection_requests/new) and the Connection Requests
// list with Accept and Delete.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";
import { openDatabase } from "../src/core/db/offers.ts";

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

function noteOf(to: string): string {
  return decodeURIComponent(to.split("note=")[1] ?? "");
}

test("Find a friend, Search results, Your Connections and Connection Requests work", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const ben = await join(base, "ben");
    const cat = await join(base, "cat");
    const rows = await db.sql<{ name: string; person_id: string }[]>`
      select name, person_id from accounts_people where name in ('ada', 'ben', 'cat')
    `;
    const idOf = (n: string) => rows.find((r) => r.name === n)?.person_id ?? "";
    const adaId = idOf("ada");
    const benId = idOf("ben");

    // Find a friend: one search box that opens Search results.
    let page = await open(base, ada, "/chat");
    assert.match(page, /<b>Find a friend<\/b>/);
    assert.match(page, /action="\/search_results"/);
    assert.match(page, /name="q\[first_name_or_last_name_cont\]"/);
    assert.match(page, />\s*Go\s*</);

    // Search results: the names that match, never the person searching.
    page = await open(base, ada, "/search_results?q%5Bfirst_name_or_last_name_cont%5D=be");
    assert.match(page, /<b>Search results<\/b>/);
    assert.match(page, />ben</);
    assert.doesNotMatch(page, />cat</);
    page = await open(base, ada, "/search_results");
    assert.match(page, />ben</);
    assert.match(page, />cat</);
    assert.doesNotMatch(page, /href="\/posts\/wall\?uuid=[^"]+">ada</);
    let r = await fetch(`${base}/search_results`, { redirect: "manual" });
    assert.match(r.headers.get("location") ?? "", /^\/accounts\/sign-in(\?|$)/);

    // Your Connections: everyone, with Add Friend for a visitor; its box posts to an address
    // the old site never answered.
    page = await (await fetch(`${base}/connections`)).text();
    assert.match(page, /Your Connections/);
    assert.match(page, /method="post" action="\/search_results"/);
    assert.match(page, />\s*GO\s*</);
    for (const n of ["ada", "ben", "cat"]) assert.match(page, new RegExp(`>${n}<`));
    assert.match(page, /Add Friend/);
    assert.match(page, /0 Connections/);
    r = await fetch(`${base}/search_results`, { method: "POST", body: "first_name=x" });
    assert.equal(r.status, 404);

    // The connection request form, then Send.
    page = await open(base, ada, `/connection_requests/new?uuid=${benId}`);
    assert.match(page, /Send a connection request to ben/);
    assert.match(page, /placeholder="Include a personal message"/);
    let to = await send(base, ada, "/messages/add", { to: benId, note: "Hi Ben" });
    assert.equal(noteOf(to), "Connection request was successfully sent to ben.");
    to = await send(base, ada, "/messages/add", { to: benId, note: "Hi Ben" });
    to =
      (
        await fetch(`${base}/connection_requests/new?uuid=nobody`, {
          redirect: "manual",
          headers: { cookie: cookie(ada) },
        })
      ).headers.get("location") ?? "";
    assert.equal(noteOf(to), "Something went wrong please try again.");

    // Connection Requests: Ben sees Ada's, with her name leading to her Feed.
    page = await open(base, ben, "/connection_requests");
    assert.match(page, /Connection Requests/);
    assert.match(page, new RegExp(`href="/feed\\?uuid=${adaId}">ada<`));
    assert.match(page, />\s*Accept\s*</);
    assert.match(page, />\s*Delete\s*</);
    const [ask] = await db.sql<{ id: string }[]>`
      select id from messages_requests where target_id = ${benId} and status = 'pending'
    `;
    to = await send(base, ben, "/messages/accept", { request: ask?.id ?? "" });
    assert.equal(noteOf(to), "You are now connected with ada.");
    page = await open(base, ben, "/connection_requests");
    assert.doesNotMatch(page, />ada</);

    // Delete: back on Connection Requests, with the old notice.
    await send(base, cat, "/messages/add", { to: benId, note: "Hi" });
    const [ask2] = await db.sql<{ id: string }[]>`
      select id from messages_requests where target_id = ${benId} and status = 'pending'
    `;
    to = await send(base, ben, "/messages/reject", { request: ask2?.id ?? "" });
    assert.match(to, /^\/connection_requests\?note=/);
    page = await open(base, ben, to);
    assert.match(page, /Connection request has been rejected\./);
    assert.doesNotMatch(page, />cat</);
    page = await open(base, ada, "/connections");
    assert.match(page, /1 Connections/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
