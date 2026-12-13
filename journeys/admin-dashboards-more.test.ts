// Presses every button on the last admin lists rebuilt from the old site's dashboards: Comments,
// Gigs, Groups, Memberships, Requests, Notifications, Post Versions, Post Tokens, Connections,
// Questionnaires, Banned Terms, and one Guest's page. For each: opens the list, searches,
// sorts, opens one row's page, and Destroys it where the old list could.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";
import { openDatabase } from "../src/core/db/offers.ts";
import { newId } from "../src/core/ids/offers.ts";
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

test("the last admin lists work like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");
    const idOf = async (name: string) =>
      (
        await db.sql<
          { person_id: string }[]
        >`select person_id from accounts_people where name = ${name}`
      )[0]?.person_id ?? "";
    const adaId = await idOf("ada");
    const beaId = await idOf("bea");

    // Something for each list: a post with a comment (which also notifies Ada), and the rest
    // put straight in.
    const to = await send(base, ada, "/posts/new", {
      type: "subject",
      parent: "",
      layer: "",
      title: "Clean water",
      body: "Clean water",
    });
    const post = to.split("/").pop() ?? "";
    const postId = (
      await db.sql<{ id: string }[]>`select id from posts_posts where number = ${post}`
    )[0]?.id;
    assert.ok(postId !== undefined, "the post was made");
    await send(base, bea, `/posts/${post}/comment`, { body: "Bea says boil it first." });
    const gig = newId();
    await db.sql`insert into bartering_gigs (id, person_id, title, area_tag, body, amount)
      values (${gig}, ${adaId}, 'Fix bike', 'Portland', 'Flat tyre', 2)`;
    const group = newId();
    await db.sql`insert into groups_groups (id, name, about, owner_id, join_mode)
      values (${group}, 'Gardeners', 'Grow food', ${adaId}, 'request')`;
    await db.sql`insert into groups_members (group_id, person_id, status)
      values (${group}, ${adaId}, 'member'), (${group}, ${beaId}, 'requested')`;
    const version = newId();
    await db.sql`insert into versions_versions (id, post_id, title, body, by_id)
      values (${version}, ${postId}, 'Clean water', 'Older words', ${adaId})`;
    await db.sql`insert into tokens_tokens (id, post_id, person_id, kind, body)
      values (${newId()}, ${postId}, ${beaId}, 'question', 'Why so cloudy?')`;
    await db.sql`insert into messages_friends (person_id, friend_id) values (${adaId}, ${beaId})`;
    await db.sql`insert into survey_questionnaires (id, name, description)
      values (${newId()}, 'Neighbours survey', 'About the street')`;
    const guest = "guest-key-for-the-journey";
    const thread = newId();
    await db.sql`insert into assistants_threads (id, visitor_id, title)
      values (${thread}, ${guest}, 'Hello')`;

    // Not for everyone.
    assert.equal(
      (await fetch(`${base}/admin/comments`, { headers: { cookie: cookie(bea) } })).status,
      404,
    );
    assert.ok(await setLevel(db, adaId, "master_admin"));

    // Each list: heading, the row, search, sort, one row's page, and Destroy.
    const walk = async (o: {
      list: string;
      h1: string;
      has: RegExp;
      word: string;
      sort: string;
      show: RegExp;
      note?: string;
    }) => {
      let page = await open(base, ada, o.list);
      assert.match(page, new RegExp(`<h1>${o.h1}</h1>`), o.list);
      assert.match(page, o.has, o.list);
      page = await open(base, ada, `${o.list}?search=${encodeURIComponent(o.word)}`);
      assert.match(page, o.has, `${o.list} search`);
      page = await open(base, ada, `${o.list}?search=nothing-like-this`);
      assert.doesNotMatch(page, o.has, `${o.list} search for nothing`);
      page = await open(base, ada, `${o.list}?order=${o.sort}&direction=desc`);
      assert.match(page, o.has, `${o.list} sorted`);
      const rowId = (page.match(new RegExp(`href="${o.list}/([^"?/]+)"`)) ?? [])[1] ?? "";
      assert.ok(rowId !== "" && rowId !== "new", `${o.list} has a row page`);
      page = await open(base, ada, `${o.list}/${rowId}`);
      assert.match(page, o.show, `${o.list} row page`);
      if (o.note === undefined) {
        assert.doesNotMatch(page, />Destroy</, `${o.list} has no Destroy`);
        return;
      }
      const gone = await send(base, ada, `${o.list}/${rowId}/destroy`, {});
      assert.equal(noteOf(gone), o.note);
      page = await open(base, ada, o.list);
      assert.doesNotMatch(page, o.has, `${o.list} after Destroy`);
    };

    await walk({
      list: "/admin/comments",
      h1: "Comments",
      has: /Bea says boil it first/,
      word: "boil",
      sort: "user",
      show: /Show Comment #/,
      note: "Comment was successfully destroyed.",
    });
    await walk({
      list: "/admin/gigs",
      h1: "Gigs",
      has: />Fix bike</,
      word: "bike",
      sort: "title",
      show: /Show Fix bike/,
      note: "Gig was successfully destroyed.",
    });
    await walk({
      list: "/admin/groups",
      h1: "Groups",
      has: /<td>Gardeners<\/td>/,
      word: "garden",
      sort: "name",
      show: /Show Group #Gardeners/,
    });
    await walk({
      list: "/admin/request",
      h1: "Requests",
      has: />bea<\/a><\/td>/,
      word: "bea",
      sort: "created_at",
      show: /Show Request #/,
      note: "Request was successfully destroyed.",
    });
    await walk({
      list: "/admin/membership",
      h1: "Memberships",
      has: />Group #Gardeners</,
      word: "gardeners",
      sort: "role",
      show: /Show Membership #/,
      note: "Membership was successfully destroyed.",
    });
    await walk({
      list: "/admin/notifications",
      h1: "Notifications",
      has: /commented on your post/,
      word: "commented",
      sort: "recipient",
      show: /Show Notification #/,
      note: "Notification was successfully destroyed.",
    });
    await walk({
      list: "/admin/post_tokens",
      h1: "Post Tokens",
      has: /Why so cloudy\?/,
      word: "cloudy",
      sort: "content",
      show: /Show PostToken #/,
      note: "Post token was successfully destroyed.",
    });
    await walk({
      list: "/admin/connections",
      h1: "Connections",
      has: />bea<\/a><\/td>/,
      word: "bea",
      sort: "friend",
      show: /Show Connection #/,
      note: "Connection was successfully destroyed.",
    });
    await walk({
      list: "/admin/post_versions",
      h1: "Post Versions",
      has: new RegExp(`>${version.slice(0, 8)}<`),
      word: version,
      sort: "active",
      show: /Older words/,
      note: "Post version was successfully destroyed.",
    });
    await walk({
      list: "/admin/questionnaires",
      h1: "Questionnaires",
      has: />Neighbours survey</,
      word: "neighbours",
      sort: "title",
      show: /Neighbours survey/,
      note: "Questionnaire was successfully destroyed.",
    });

    // The old addresses open the pages here.
    let page = await open(base, ada, "/master_admin/questionnaires");
    assert.match(page, /<h1>Questionnaires<\/h1>/);
    page = await open(base, ada, "/master_admin/comments");
    assert.match(page, /<h1>Comments<\/h1>/);

    // Banned Terms: the old address opens this copy's list, where terms are added and removed.
    page = await open(base, ada, "/admin/banned_terms");
    assert.match(page, /<h1>Banned Terms<\/h1>/);
    await send(base, ada, "/moderation/words", { word: "spamword" });
    page = await open(base, ada, "/moderation/words");
    assert.match(page, />spamword</);
    await send(base, ada, "/moderation/words", { remove: "spamword" });
    page = await open(base, ada, "/moderation/words");
    assert.doesNotMatch(page, />spamword</);

    // A Guest's page, from the Guests list, with its AI Chat History button.
    page = await open(base, ada, "/admin/master-guests");
    assert.match(page, new RegExp(`href="/admin/master-guests/${guest}"`));
    page = await open(base, ada, `/admin/master-guests/${guest}`);
    assert.match(page, /Show Guest #/);
    assert.match(page, />Remaining Tokens</);
    assert.match(page, new RegExp(`href="/assistants/admin/${thread}"[^>]*>\\s*AI Chat History`));
    page = await open(base, ada, `/master_admin/guests/${guest}`);
    assert.match(page, /Show Guest #/);
    assert.equal(
      (await fetch(`${base}/admin/master-guests/nobody`, { headers: { cookie: cookie(ada) } }))
        .status,
      404,
    );

    // One document the AI helper wrote, at its old master admin address.
    const doc = newId();
    await db.sql`insert into admin_user_assistant_documents (id, title, person_id)
      values (${doc}, 'Water plan', ${beaId})`;
    page = await open(base, ada, `/master_admin/user_assistant_documents/${doc}`);
    assert.match(page, /Water plan/);

    // The Admin Area lists them all.
    page = await open(base, ada, "/admin");
    for (const path of [
      "/admin/comments",
      "/admin/gigs",
      "/admin/groups",
      "/admin/membership",
      "/admin/request",
      "/admin/notifications",
      "/admin/post_versions",
      "/admin/post_tokens",
      "/admin/connections",
      "/admin/blocked_ips",
      "/admin/users",
    ])
      assert.match(page, new RegExp(`href="${path}"`), path);
    assert.match(await open(base, ada, "/master_admin"), /href="\/master_admin\/questionnaires"/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
