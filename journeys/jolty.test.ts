// Uses Jolty the way Tony would (LNP50): the master admin opens /posts/jolty, sets Jolty's
// picture from the terminal with the night program's key, adds something to cover and presses
// Post one now. Jolty's post covers the added thing first (no picture of its own), goes to
// Mastodon right away and waits for Facebook tonight. A long public post of the master admin
// joins the list; other people never see the page. Jolty signs its posts -Jolty, and answers
// a message sent to it (LNP50b), replies to comments on its posts and is everyone's friend
// once (LNP50d).
import { test } from "node:test";
import assert from "node:assert/strict";
import { startRig } from "../tools/rig.ts";
import { openDatabase } from "../src/core/db/offers.ts";
import { setLevel } from "../src/core/permissions/offers.ts";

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

async function send(base: string, p: Person, path: string, form: [string, string][]) {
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
  await send(base, p, "/accounts/sign-up", [
    ["name", name],
    ["email", `${name}@example.org`],
    ["password", `A-long-password-for-${name}1`],
  ]);
  return p;
}

// A small PNG's bytes (the site reads the first bytes to know the kind).
function png(): Uint8Array<ArrayBuffer> {
  const b = new Uint8Array(300);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return b;
}

test("Jolty posts what was not covered yet, with its picture, everywhere", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const ben = await join(base, "ben");
    const [row] = await db.sql<{ person_id: string }[]>`
      select person_id from accounts_people where name = 'ada'
    `;
    assert.ok(await setLevel(db, row?.person_id ?? "", "master_admin"));
    // A long public post of the master admin joins Jolty's list; a test post does not.
    await send(base, ada, "/posts/new", [
      ["type", "subject"],
      ["title", "Tool library for the neighborhood"],
      ["body", "<p>We opened a tool library so neighbors can borrow drills and ladders.</p>"],
    ]);
    await send(base, ada, "/posts/new", [
      ["type", "subject"],
      ["title", "image test"],
      ["body", "<p>Just checking that pictures work on every platform we post to now.</p>"],
    ]);

    // The old site's Jolty, as the bridge brings it, with one post.
    await db.sql`
      insert into accounts_people (person_id, name, old_uuid)
      values ('oldjolty', 'Jolty (Needpedia''s Official Mascot Account)', 'old-jolty-uuid')
    `;
    await db.sql`
      insert into posts_posts (id, home, owner_id, post_type, title, body)
      values ('oldjoltypost', 'o.needpedia.org', 'oldjolty', 'social', 'Old cheer', '<p>Yay</p>')
    `;

    assert.equal((await fetch(`${base}/posts/jolty`)).status, 404);
    assert.doesNotMatch(await open(base, ben, "/posts/jolty"), /Post one now/);
    let page = await open(base, ada, "/posts/jolty");
    assert.match(page, /Post one now/);
    assert.match(page, /Jolty has no picture yet/);
    assert.match(page, /Mastodon, Bluesky, Facebook \(tonight\)/);
    assert.match(page, /Built<\/strong>/);
    const listed = await db.sql<
      { words: string }[]
    >`select words from posts_jolty where source = 'post'`;
    assert.deepEqual(
      listed.map((r) => r.words.split("\n")[0]),
      ["Tool library for the neighborhood"],
    );

    // The old site's Jolty is now part of Jolty: its post is Jolty's, it is gone from People.
    const [jid] = await db.sql<{ value: string }[]>`
      select value from posts_jolty_state where name = 'person'
    `;
    const [old] = await db.sql<{ owner_id: string }[]>`
      select owner_id from posts_posts where id = 'oldjoltypost'
    `;
    assert.equal(old?.owner_id, jid?.value);
    const [moved] = await db.sql<{ old_uuid: string | null }[]>`
      select old_uuid from accounts_people where person_id = ${jid?.value ?? ""}
    `;
    assert.equal(moved?.old_uuid, "old-jolty-uuid");
    const people = await open(base, ben, "/posts?tab=people&name=Jolty");
    assert.equal(people.match(/class="person-chip"/g)?.length, 1);
    assert.match(people, /class="person-chip-face"/);
    // Someone else's Wall says whose it is.
    const wall = await open(base, ben, `/posts/wall?uuid=${jid?.value ?? ""}`);
    assert.match(wall, /Jolty(&#39;|')s Posts/);
    assert.match(wall, /Post on Jolty(&#39;|')s Wall/);
    assert.doesNotMatch(wall, /Your Posts/);

    // Jolty's picture from the terminal, with the night program's key.
    const nightKey = "stand-in-night-key-for-tests";
    const pic = new FormData();
    pic.append("picture", new Blob([png()], { type: "image/png" }), "Jolty.png");
    const wrong = await fetch(`${base}/posts/jolty/picture`, {
      method: "POST",
      headers: { "x-night-key": "not-the-key-at-all-nope" },
      body: pic,
    });
    assert.equal(wrong.status, 404);
    const set = await fetch(`${base}/posts/jolty/picture`, {
      method: "POST",
      headers: { "x-night-key": nightKey },
      body: pic,
    });
    assert.deepEqual(await set.json(), { ok: true, why: "" });
    page = await open(base, ada, "/posts/jolty");
    assert.doesNotMatch(page, /Jolty has no picture yet/);

    // Something added goes first.
    await send(base, ada, "/posts/jolty", [
      ["do", "add"],
      ["words", "Tony ran a free repair cafe at the library on Saturday."],
    ]);
    const to = await send(base, ada, "/posts/jolty", [["do", "now"]]);
    assert.match(to, /^\/posts\/\w+$/);
    const post = await open(base, ada, to);
    assert.match(post, /repair cafe/);
    assert.match(post, /<a href="\/posts\/wall\?uuid=[^"]+"[^>]*>-Jolty<\/a>/);
    const [made] = await db.sql<{ id: string; owner: string; type: string }[]>`
      select p.id, a.name as owner, p.post_type as type from posts_posts p
      join accounts_people a on a.person_id = p.owner_id
      where p.number = ${to.split("/").pop() ?? ""}
    `;
    assert.equal(made?.owner, "Jolty");
    assert.equal(made?.type, "social");
    const pictures = await db.sql`select 1 from posts_pictures where post_id = ${made?.id ?? ""}`;
    assert.equal(pictures.length, 0);
    let shared: { platform: string; state: string }[] = [];
    for (let i = 0; i < 40; i++) {
      shared = await db.sql<{ platform: string; state: string }[]>`
        select platform, state from posts_shared_out where post_id = ${made?.id ?? ""}
        order by platform
      `;
      if (shared.filter((s) => s.state === "sent").length === 2) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.deepEqual(
      shared.map((s) => `${s.platform} ${s.state}`),
      ["bluesky sent", "facebook waiting", "mastodon sent"],
    );

    // Covered things are not covered again; skipping takes one off the list.
    page = await open(base, ada, "/posts/jolty");
    assert.match(page, /Posted lately/);
    const covered = await db.sql`
      select 1 from posts_jolty where words like '%repair cafe%' and covered_at is not null
    `;
    assert.equal(covered.length, 1);
    const [first] = await db.sql<{ id: string }[]>`
      select id from posts_jolty where covered_at is null and not skipped limit 1
    `;
    await send(base, ada, "/posts/jolty", [
      ["do", "skip"],
      ["item", first?.id ?? ""],
    ]);
    const skipped =
      await db.sql`select 1 from posts_jolty where id = ${first?.id ?? ""} and skipped`;
    assert.equal(skipped.length, 1);
    // A message to Jolty gets an answer.
    const [kept] = await db.sql<{ value: string }[]>`
      select value from posts_jolty_state where name = 'person'
    `;
    const chat = await send(base, ben, "/messages/start", [["to", kept?.value ?? ""]]);
    assert.match(chat, /^\/messages\/c\/\S+$/);
    await send(base, ben, "/messages/send", [
      ["conversation", chat.split("/").pop() ?? ""],
      ["body", "Hi Jolty, what is Needpedia?"],
    ]);
    let talk = "";
    for (let i = 0; i < 40 && !talk.includes("Stand-in reply to"); i++) {
      await new Promise((r) => setTimeout(r, 100));
      talk = await open(base, ben, chat);
    }
    assert.match(talk, /Stand-in reply to: Hi Jolty, what is Needpedia\?/);
    // Out of answers for the day, Ben hears so once, not after every message (LNP51).
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(
      new Date(),
    );
    const [benRow] = await db.sql<{ person_id: string }[]>`
      select person_id from accounts_people where name = 'ben'
    `;
    await db.sql`
      insert into posts_jolty_state (name, value)
      values (${`answers:${benRow?.person_id ?? ""}:${today}`}, '20')
      on conflict (name) do update set value = '20'
    `;
    const convo = chat.split("/").pop() ?? "";
    for (const words of ["One more?", "And another?"]) {
      await send(base, ben, "/messages/send", [
        ["conversation", convo],
        ["body", words],
      ]);
      await new Promise((r) => setTimeout(r, 600));
    }
    const busy = (await open(base, ben, chat)).match(/I(&#39;|')ve talked a lot today/g) ?? [];
    assert.equal(busy.length, 1, "the out-of-answers note comes once");
    await db.sql`delete from posts_jolty_state where name like ${`answers:${benRow?.person_id ?? ""}:%`}`;
    // The open conversation asks how many messages there are, to show new ones by itself.
    assert.deepEqual(JSON.parse(await open(base, ben, `${chat}/count`)), { n: 5 });
    assert.match(talk, /data-send-box/);
    assert.match(talk, /chat-live\.js/);
    assert.match(talk, /<a class="chat-face big" href="\/posts\/wall\?uuid=/);
    // A comment on Jolty's post gets a reply under it, and the commenter is told.
    await send(base, ben, `${to}/comment`, [["body", "Nice work on the repair cafe!"]]);
    let replies: { body: string }[] = [];
    for (let i = 0; i < 40 && replies.length === 0; i++) {
      await new Promise((r) => setTimeout(r, 100));
      replies = await db.sql<{ body: string }[]>`
        select c.body from posts_comments c join accounts_people a on a.person_id = c.person_id
        where c.post_id = ${made?.id ?? ""} and a.name = 'Jolty' and c.parent_id is not null
      `;
    }
    assert.match(replies[0]?.body ?? "", /Stand-in reply to: .*Nice work on the repair cafe!/s);
    // Deleting a comment from Jolty's Wall comes back to the Wall, not the post's own page
    // (LNP51). Tony: "when I hit delete on my last test comment to a Jolty post, it took me to a
    // totally random page"
    const joltyWall = `/posts/wall?uuid=${kept?.value ?? ""}`;
    const [mine] = await db.sql<{ id: string }[]>`
      select c.id from posts_comments c join accounts_people a on a.person_id = c.person_id
      where c.post_id = ${made?.id ?? ""} and a.name = 'ben' and c.deleted_at is null
    `;
    const wallPage = await open(base, ben, joltyWall);
    const gone = `${to}/comment/${mine?.id ?? ""}/delete?back=${encodeURIComponent(joltyWall)}`;
    assert.ok(
      wallPage.includes(gone.replace(/&/g, "&amp;")),
      "Delete on the Wall carries the way back",
    );
    assert.equal(await send(base, ben, gone, []), `${joltyWall}#post-${made?.id ?? ""}`);

    // Jolty is everyone's friend; someone who unfriends it stays unfriended.
    const joltyId = kept?.value ?? "";
    const friendsOf = async (name: string) =>
      db.sql`
        select 1 from messages_friends f join accounts_people a
          on a.person_id in (f.person_id, f.friend_id)
        where a.name = ${name} and ${joltyId} in (f.person_id, f.friend_id)
      `;
    const cara = await join(base, "cara");
    let caraFriends: unknown[] = [];
    for (let i = 0; i < 40 && caraFriends.length === 0; i++) {
      await new Promise((r) => setTimeout(r, 100));
      caraFriends = await friendsOf("cara");
    }
    assert.equal(caraFriends.length, 1);
    assert.equal((await friendsOf("ben")).length, 1);
    await send(base, cara, "/messages/unfriend", [["uuid", joltyId]]);
    await join(base, "dan");
    await new Promise((r) => setTimeout(r, 500));
    assert.equal((await friendsOf("cara")).length, 0);
    assert.equal((await friendsOf("dan")).length, 1);
    // Switched off, the page says so.
    await send(base, ada, "/posts/jolty", [["do", "off"]]);
    assert.match(await open(base, ada, "/posts/jolty"), /Jolty is switched off/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
