// Everyone's BCB (LNP31): a signed-in person's own personal AI at /BCB, with Your Interests,
// What Needpedia and its tech are, and Running your own systems always on its side. What they
// say in Your Interests goes with every other BCB chat; BCB chats stay apart from Yvonne's; a
// post the BCB writes goes on their Wall with one press of a button.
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
  const r = await fetch(base + path, { headers: { cookie: cookie(p) }, redirect: "manual" });
  keep(p, r);
  const to = r.headers.get("location");
  if (to !== null) return open(base, p, to.replace("#end", ""));
  return r.text();
}

test("everyone's BCB", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    // Signed out: what a BCB is, and a way in.
    const bea: Person = { jar: new Map() };
    let page = await open(base, bea, "/BCB");
    assert.match(page, /Sign in or join to get yours/);

    await send(base, bea, "/accounts/sign-up", {
      name: "bea",
      email: "bea@example.org",
      password: `Aa1!${randomBytes(18).toString("base64url")}`,
    });
    page = await open(base, bea, "/BCB");
    assert.match(page, /Hi bea! I&#39;m your BCB/, "opens on Your Interests");
    assert.match(page, /class="bcb-pinned"/);
    for (const title of ["Your Interests", "What Needpedia and its tech are", "Running your own"])
      assert.ok(page.includes(title), `${title} is pinned`);
    assert.match(page, /href="\/AI">Ask Yvonne/);
    // The three threads, in order, as Your Threads lists them (LNP36b).
    const right = page.slice(page.indexOf(`id="bcb-right"`));
    const ids = [...right.matchAll(/href="\/BCB\?thread=([0-9a-z]{26})#end"/g)].map((m) => m[1]);
    const [interests, needpedia] = ids;
    assert.ok(interests !== undefined && needpedia !== undefined);

    // Opening it again doesn't make the threads twice.
    await open(base, bea, "/BCB");
    const pins = await db.sql<{ n: number }[]>`
      select count(*)::int as n from assistants_threads where assistant = 'BCB' and pin <> ''`;
    assert.equal(pins[0]?.n, 3);

    // Talking in Your Interests, then in another thread: what they said goes with it.
    let to = await send(base, bea, "/assistants/send", {
      thread: interests ?? "",
      body: "I love community gardens",
    });
    assert.equal(to, `/BCB?thread=${interests}#end`);
    to = await send(base, bea, "/assistants/send", {
      thread: needpedia ?? "",
      body: "What is a layer?",
    });
    page = await open(base, bea, to.replace("#end", ""));
    assert.match(page, /Stand-in reply to: What is a layer\?/);
    // The built BCB file (journeys run where the site is built).
    const built = "../dist/rooms/assistants/bcb.js";
    type Read = { key: string; title: string; body: string };
    const { bcbBrief, readsBrief } = (await import(built)) as {
      bcbBrief: (
        db: unknown,
        person: string,
        thread: string,
        pin: string,
      ) => Promise<{ purpose: string; reads: Read[] }>;
      readsBrief: (reads: Read[], greys: Map<string, string>) => { text: string };
    };
    const who = await db.sql<{ person_id: string }[]>`
      select person_id from accounts_people where name = 'bea'`;
    const parts = await bcbBrief(db, who[0]?.person_id ?? "", needpedia ?? "", "needpedia");
    // As the BCB gets it (LNP33): the purpose, then its reads.
    const brief = parts.purpose + readsBrief(parts.reads, new Map()).text;
    assert.match(brief, /From their Your Interests thread/);
    assert.match(brief, /I love community gardens/);
    assert.match(brief, /What Needpedia and its tech are/, "the thread's knowledge goes with it");
    assert.match(brief, /siloed by design/);

    // Yvonne's page lists only Yvonne's chats, and links to the BCB.
    await send(base, bea, "/assistants/send", { thread: "", body: "Hello Yvonne" });
    page = await open(base, bea, "/AI");
    assert.match(page, /href="\/BCB">Your BCB/);
    assert.doesNotMatch(page, /Your Interests/);
    page = await open(base, bea, "/BCB");
    assert.doesNotMatch(page, /Hello Yvonne/);

    // A post the BCB wrote: a button puts it on their Wall.
    to = await send(base, bea, "/assistants/send", {
      thread: "",
      bcb: "yes",
      body: "[[post: Garden day]]Come plant with us on Saturday[[/post]]",
    });
    page = await open(base, bea, to.replace("#end", ""));
    assert.match(page, /class="bcb-post"/);
    assert.match(page, /Post it on my Wall/);
    await send(base, bea, "/posts/new", {
      type: "social",
      parent: "",
      layer: "",
      title: "Garden day",
      body: "Come plant with us on Saturday",
    });
    page = await open(base, bea, "/posts/wall");
    assert.match(page, /Come plant with us on Saturday/);

    // Project Leapfrog is in every AI's knowledge.
    const k = await db.sql<{ part: string }[]>`
      select part from assistants_knowledge where title = 'Project Leapfrog'`;
    assert.equal(k[0]?.part, "all");
  } finally {
    await db.close();
    await rig.stop();
  }
});
