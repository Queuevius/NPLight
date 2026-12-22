// The Servers page (LNP54): copies of Needpedia share posts only when their captains (master
// admins) connected them. Two copies: one captain asks, one agrees, the other captain is told
// and can veto; then posts cross; cutting off, parting and the old site's switch stop them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";
import { openDatabase, type Database } from "../src/core/db/offers.ts";
import { setLevel } from "../src/core/permissions/offers.ts";

type Person = { base: string; jar: Map<string, string> };

const cookie = (p: Person) => [...p.jar].map(([k, v]) => `${k}=${v}`).join("; ");

async function send(p: Person, path: string, form: Record<string, string>): Promise<string> {
  const r = await fetch(p.base + path, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded", cookie: cookie(p) },
    body: new URLSearchParams(form).toString(),
  });
  for (const line of r.headers.getSetCookie()) {
    const pair = line.split(";")[0] ?? "";
    const at = pair.indexOf("=");
    if (at > 0) p.jar.set(pair.slice(0, at), pair.slice(at + 1));
  }
  return decodeURIComponent(r.headers.get("location") ?? String(r.status));
}

async function open(p: Person, path: string): Promise<string> {
  const r = await fetch(p.base + path, { headers: { cookie: cookie(p) } });
  return (await r.text()).replaceAll("&#39;", "'");
}

async function join(base: string, name: string, db: Database | null = null): Promise<Person> {
  const p: Person = { base, jar: new Map() };
  await send(p, "/accounts/sign-up", {
    name,
    email: `${name}@example.org`,
    password: `Aa1!${randomBytes(18).toString("base64url")}`,
  });
  if (db !== null) {
    const row = (await db.sql`select person_id from accounts_people where name = ${name}`)[0];
    assert.ok(await setLevel(db, String(row?.["person_id"]), "master_admin"));
  }
  return p;
}

async function until(p: Person, path: string, want: RegExp, what: string): Promise<string> {
  let page = "";
  for (let i = 0; i < 120; i++) {
    page = await open(p, path);
    if (want.test(page)) return page;
    await new Promise((r) => setTimeout(r, 250));
  }
  assert.fail(
    `${what}\n${page
      .replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " ")
      .slice(-3000)}`,
  );
}

const idIn = (page: string): string => /id="ask-([0-9a-z]{26})"/.exec(page)?.[1] ?? "";
const subject = (p: Person, title: string) =>
  send(p, "/posts/new", { type: "subject", parent: "", layer: "", title, body: `On ${title}` });

test("servers share posts only when their captains connect them", async () => {
  const rig = await startRig();
  const dbA = openDatabase(rig.a.databaseUrl);
  const dbB = openDatabase(rig.b.databaseUrl);
  const hostA = new URL(rig.a.url).host;
  const hostB = new URL(rig.b.url).host;
  try {
    const ada = await join(rig.a.url, "ada", dbA);
    const abe = await join(rig.a.url, "abe", dbA);
    const anna = await join(rig.a.url, "anna");
    const bea = await join(rig.b.url, "bea", dbB);
    const bob = await join(rig.b.url, "bob");

    // Everyone sees the list; only captains get controls, and only they can use them.
    let page = await open(anna, "/network");
    assert.match(page, /Needpedia Original/);
    assert.doesNotMatch(page, /For server captains/);
    assert.equal(await send(anna, "/network/do", { act: "social", said: "off" }), "404");
    assert.match(await open(ada, "/network"), /Connect another Needpedia server/);

    // Not connected: a person can't follow someone there, and a follow sent anyway is not taken.
    assert.match(await send(anna, "/fediverse", { account: `bob@${hostB}` }), /isn't connected/);
    const followers = await dbB.sql`select 1 from core_federation_followers`;
    assert.equal(followers.length, 0);

    // One captain asks, a captain there vetoes nothing but says no; then a second ask is agreed.
    assert.match(await send(ada, "/network/do", { act: "link", host: hostB }), /Asked\./);
    page = await until(bea, "/network", /asks to connect that site/, "the ask arrives");
    await send(bea, "/network/do", { act: "answer-link", id: idIn(page), said: "no", why: "Soon" });
    await until(ada, "/network", /said no to connecting \(bea: Soon\)/, "the no comes back");

    await send(ada, "/network/do", { act: "link", host: hostB });
    page = await until(bea, "/network", /asks to connect that site/, "the second ask arrives");
    await send(bea, "/network/do", { act: "answer-link", id: idIn(page), said: "yes" });
    page = await until(abe, "/network", /value="veto"/, "the other captain may veto");
    assert.match(await open(abe, "/notifications"), /wants to join the network/);

    // A veto needs a reason; one veto out of one other captain is more than half.
    const first = idIn(page);
    const veto = { act: "answer", id: first, said: "veto" };
    assert.match(await send(abe, "/network/do", veto), /Please say why/);
    await until(ada, "/network", /3 captains on 2 servers/, "both servers said how many captains");
    await send(abe, "/network/do", { ...veto, why: "Too new" });
    await until(ada, "/network", /did not join/, "more than half vetoed");
    await until(bea, "/network", /did not join/, "the other server hears it");

    // Asked again; the week passes with nobody saying anything, and it joins.
    await send(ada, "/network/do", { act: "link", host: hostB });
    page = await until(bea, "/network", /asks to connect that site/, "asked again");
    await send(bea, "/network/do", { act: "answer-link", id: idIn(page), said: "yes" });
    await until(abe, "/network", /value="veto"/, "open again");
    await dbA.sql`update network_asks set ends_at = now() where state = 'open'`;
    const joined = (host: string) => new RegExp(`${host}/">${host}</a>`);
    await until(anna, "/network", joined(hostB), "A lists B");
    await until(bob, "/network", joined(hostA), "B lists A");

    // Connected: each keeps the other's new public posts, without anyone following anyone.
    for (const db of [dbA, dbB])
      for (let i = 0; i < 160; i++) {
        const f = await db.sql`select 1 from network_servers where followed = 'accepted'`;
        if (f.length > 0) break;
        await new Promise((r) => setTimeout(r, 250));
        assert.ok(i < 159, "the sites follow each other");
      }
    await subject(bob, "Rain barrels");
    await until(anna, "/network", /Rain barrels/, "B's post is kept on A");
    assert.match(await send(anna, "/fediverse", { account: `bob@${hostB}` }), /request sent/);

    // Cut off at once, by one captain: hidden here, and nothing more comes.
    await send(abe, "/network/do", { act: "cut", host: hostB, why: "Spam" });
    page = await open(anna, "/network");
    assert.match(page, /cut off by this site/);
    assert.doesNotMatch(page, /Rain barrels/);
    assert.match(await open(ada, "/notifications"), /is cut off from this site/);
    await subject(bob, "While cut off");
    // Posts go out every five seconds: this one has gone, and was refused, by then.
    await new Promise((r) => setTimeout(r, 7000));
    await send(abe, "/network/do", { act: "uncut", host: hostB });
    await subject(bob, "After it");
    page = await until(anna, "/network", /After it/, "posts cross again");
    assert.match(page, /Rain barrels/);
    assert.doesNotMatch(page, /While cut off/);
    // Anna follows Bob himself too: she sees his posts whichever way they came.
    await until(anna, "/fediverse/feed", /After it/, "in Anna's own feed");

    // B parts. Its only captain asked and there is no larger network, so it is at once. Each
    // side keeps what it had, and new posts stay home.
    assert.match(await send(bea, "/network/do", { act: "part", why: "Our own way" }), /parted/);
    await until(ada, "/network", /parted from the network/, "A hears it");
    assert.doesNotMatch(await open(anna, "/network"), joined(hostB));
    await subject(bob, "After parting");
    await new Promise((r) => setTimeout(r, 7000));
    const kept = await dbA.sql<{ content: string }[]>`select content from core_federation_posts`;
    const all = kept.map((k) => k.content).join(" ");
    assert.match(all, /Rain barrels/);
    assert.doesNotMatch(all, /After parting/);

    // The old site has its own switch: off refuses its programs, on takes them again.
    const old = (key: string) =>
      fetch(`${rig.a.url}/bridge/own-wiki`, { headers: { "x-bridge-key": key } });
    await old("ask");
    const row = (await dbA.sql`select value from bridge_state where name = 'key'`)[0];
    const key = String(row?.["value"]);
    assert.equal((await old(key)).status, 200);
    await send(ada, "/network/do", { act: "cut", host: "o.needpedia.org" });
    assert.equal((await old(key)).status, 503);
    await send(ada, "/network/do", { act: "uncut", host: "o.needpedia.org" });
    assert.equal((await old(key)).status, 200);
  } finally {
    await dbA.close();
    await dbB.close();
    await rig.stop();
  }
});
