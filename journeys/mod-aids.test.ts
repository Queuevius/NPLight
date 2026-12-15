// A group's mod aid (LNP27, LNP28): the pop-up with the robot after someone creates their first
// group, the mod aid's page (settings, instructions, blocked people), the instructions anyone
// can read, NVC Gleaning, and its reading of comments on the
// group's posts: hiding an abusive one (only the writer and the group's admins still see it,
// and an admin puts it back), a reply waiting to be sent, a note, a blocked person kept out,
// and held comments let in once read. On the test copy the AI is a stand-in that answers with
// the words it was sent, so a comment carrying VERDICT, REPLY and NOTE lines plays its answer.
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

async function where(base: string, p: Person, path: string): Promise<string> {
  const r = await fetch(base + path, { headers: { cookie: cookie(p) }, redirect: "manual" });
  return r.headers.get("location") ?? "";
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

// Waits for the mod aid, which reads new comments every 15 seconds.
async function until(what: string, check: () => Promise<boolean>): Promise<void> {
  for (let i = 0; i < 90; i += 1) {
    if (await check()) return;
    await new Promise((done) => {
      setTimeout(done, 1000);
    });
  }
  assert.fail(`waited too long for: ${what}`);
}

test("a group's mod aid hides abuse, writes replies, keeps out blocked people", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");
    const cy = await join(base, "cy");
    const visitor: Person = { jar: new Map() };
    const made = await send(base, ada, "/groups/new", {
      name: "River crew",
      about: "Cleaning the river",
      join: "open",
    });
    const groupAt = made.split("?")[0] ?? "";
    const groupId = groupAt.split("/").pop() ?? "";

    // After Ada creates her first group, the pop-up with the robot opens; only that once.
    assert.ok(made.endsWith("#mod-aid-hello"), "pop-up opens after the first group");
    assert.equal(await where(base, ada, groupAt), "", "opening a group doesn't open it");
    let page = await open(base, ada, groupAt);
    assert.ok(page.includes('id="mod-aid-hello"') && page.includes("Meet your mod aid"), "hello");
    assert.ok(page.includes('class="robot-picture robot-big"'), "robot picture");
    assert.ok(page.includes("robot-swatter") && page.includes("!@&amp;*!"), "robot swats");
    assert.ok(page.includes("filtering out abusive comments"), "what it does");
    assert.ok(page.includes(`href="/groups/${groupId}/mod-aid"`), "mod aid button");
    const second = await send(base, ada, "/groups/new", { name: "Hill crew", join: "open" });
    assert.ok(!second.includes("#mod-aid-hello"), "pop-up only once");
    page = await open(base, bea, groupAt);
    assert.ok(!page.includes("mod-aid-hello") && !page.includes('/mod-aid"'), "not for others");
    assert.ok(page.includes(`href="/groups/${groupId}/mod-aid/instructions"`), "public link");

    // The mod aid's page is for the people who run the group.
    assert.equal(await where(base, bea, `${groupAt}/mod-aid`), groupAt, "others sent back");
    page = await open(base, ada, `${groupAt}/mod-aid`);
    assert.ok(page.includes("Mod aid for River crew"), "page");
    assert.ok(page.includes("Needpedia&#39;s rules for mod aids"), "Needpedia's rules shown");
    assert.ok(page.includes("Nothing yet."), "empty log");
    let to = await send(base, ada, `${groupAt}/mod-aid/settings`, {
      on: "yes",
      abuse: "hide",
      replies: "draft",
      updates: "each",
      links: "yes",
      floods: "yes",
    });
    assert.ok(to.includes("note=Saved."), "settings saved");
    page = await open(base, ada, `${groupAt}/mod-aid`);
    assert.ok(page.includes('<option value="draft" selected'), "replies kept");
    to = await send(base, ada, `${groupAt}/mod-aid/rules`, {
      title: "Meetings",
      body: "Answer questions about meetings: we meet Thursdays at 6.",
    });
    assert.ok(to.includes("note=Added."), "instruction added");
    page = await open(base, ada, `${groupAt}/mod-aid`);
    assert.ok(page.includes("we meet Thursdays at 6."), "instruction listed");
    assert.ok(page.includes("see what they see"), "admins told the instructions are public");
    const ruleId = /mod-aid\/rules\/([0-9a-z]{26})\/edit/.exec(page)?.[1] ?? "";
    to = await send(base, ada, `${groupAt}/mod-aid/rules/${ruleId}/edit`, {
      title: "Meetings",
      body: "Answer questions about meetings: we meet Thursdays at 6, by the bridge.",
    });
    assert.ok(to.includes("note=Changed."), "instruction changed");
    // Anyone can read the instructions and Needpedia's rules, signed in or not; nothing else.
    page = await open(base, visitor, `${groupAt}/mod-aid/instructions`);
    assert.ok(page.includes("Thursdays at 6, by the bridge."), "anyone reads the instructions");
    assert.ok(page.includes("Needpedia&#39;s rules for mod aids") && page.includes("changed "));
    assert.ok(!page.includes("What your mod aid did") && !page.includes("Blocked people"));
    assert.ok(!page.includes("/rules/"), "no way to change them");

    // Ada posts as the group, then speaks for herself again.
    await send(base, ada, "/groups/act-as", { group: groupId, back: "/posts" });
    to = await send(base, ada, "/posts/new", {
      type: "subject",
      parent: "",
      layer: "",
      title: "River cleanup day",
      body: "Come help clean the river.",
    });
    const post = to.split("/").pop() ?? "";
    await send(base, ada, "/groups/act-as", { group: "", back: "/posts" });
    const groupOf = await db.sql<{ group_id: string | null }[]>`
      select group_id from posts_posts where number = ${post}`;
    assert.equal(groupOf[0]?.group_id, groupId, "the post is the group's");

    // An abusive comment: hidden from everyone but its writer and the group's admins.
    await send(base, bea, `/posts/${post}/comment`, {
      body: "VERDICT: HIDE | name-calling\nYou are all fools.",
    });
    await until("the abusive comment is hidden", async () => {
      const rows = await db.sql<{ aid: string }[]>`
        select aid from posts_comments where body like '%all fools%'`;
      return rows[0]?.aid === "hidden";
    });
    page = await open(base, visitor, `/posts/${post}`);
    assert.ok(!page.includes("all fools"), "others don't see it");
    page = await open(base, bea, `/posts/${post}`);
    assert.ok(
      page.includes("all fools") && page.includes("Hidden by the group&#39;s mod aid"),
      "writer",
    );
    page = await open(base, ada, `/posts/${post}`);
    assert.ok(page.includes("all fools") && page.includes("Put it back"), "admin can put back");
    page = await open(base, ada, "/notifications");
    assert.ok(page.includes("Your mod aid for River crew hid a comment."), "told right away");
    page = await open(base, ada, `${groupAt}/mod-aid`);
    assert.ok(page.includes("Hid a comment") && page.includes("name-calling"), "in the log");

    // A question the instructions answer: a reply waits for Ada, with a note.
    await send(base, bea, `/posts/${post}/comment`, {
      body: "VERDICT: OK\nREPLY: We meet Thursdays at 6.\nNOTE: Someone asked about meetings.",
    });
    await until("the reply waits", async () => {
      const rows = await db.sql<{ n: number }[]>`
        select count(*)::int as n from groups_aid_log where kind = 'reply' and status = 'waiting'`;
      return (rows[0]?.n ?? 0) > 0;
    });
    page = await open(base, ada, `${groupAt}/mod-aid`);
    assert.ok(page.includes("Replies waiting for you"), "waiting replies");
    assert.ok(page.includes("Someone asked about meetings."), "the note");
    const logId = /mod-aid\/log\/([0-9a-z]{26})\/send/.exec(page)?.[1] ?? "";
    to = await send(base, ada, `${groupAt}/mod-aid/log/${logId}/send`, {
      reply: "We meet Thursdays at 6, by the bridge.",
    });
    assert.equal(to, `/posts/${post}#comments`, "sent");
    page = await open(base, visitor, `/posts/${post}`);
    assert.ok(
      page.includes("by the bridge") && page.includes("written by the group&#39;s mod aid"),
    );

    // Ada puts the hidden comment back: now everyone sees it, and the mod aid leaves it alone.
    const hidden = await db.sql<{ id: string }[]>`
      select id from posts_comments where body like '%all fools%'`;
    await send(base, ada, `/groups/comments/${hidden[0]?.id ?? ""}/put-back`, {});
    page = await open(base, visitor, `/posts/${post}`);
    assert.ok(page.includes("all fools"), "put back");

    // Blocked people are kept out without asking the AI.
    to = await send(base, ada, `${groupAt}/mod-aid/block`, { name: "cy" });
    assert.ok(to.includes("note=Blocked."), "blocked");
    await send(base, cy, `/posts/${post}/comment`, { body: "Hello river people." });
    await until("the blocked person's comment is hidden", async () => {
      const rows = await db.sql<{ aid: string }[]>`
        select aid from posts_comments where body = 'Hello river people.'`;
      return rows[0]?.aid === "hidden";
    });
    page = await open(base, ada, `${groupAt}/mod-aid`);
    assert.ok(page.includes("Someone the group blocked."), "why");

    // NVC Gleaning: the abusive comment is hidden and the admins get the useful part of it.
    await send(base, ada, `${groupAt}/mod-aid/settings`, {
      on: "yes",
      abuse: "glean",
      replies: "off",
      updates: "each",
    });
    page = await open(base, ada, `${groupAt}/mod-aid`);
    assert.ok(page.includes('<option value="glean" selected'), "gleaning chosen");
    await send(base, bea, `/posts/${post}/comment`, {
      body:
        "You useless clowns never post the meeting place.\nVERDICT: HIDE | insults\n" +
        "GLEAN: Bea needs the meeting place posted.\nNOTE: NONE",
    });
    await until("the abusive comment is gleaned", async () => {
      const rows = await db.sql<{ glean: string }[]>`
        select glean from groups_aid_log where kind = 'hidden' and said like '%useless clowns%'`;
      return (rows[0]?.glean ?? "") !== "";
    });
    page = await open(base, ada, `${groupAt}/mod-aid`);
    assert.ok(page.includes("What may be useful for you"), "gleaned part shown");
    assert.ok(page.includes("Bea needs the meeting place posted."), "the useful part");
    assert.ok(page.includes("The whole comment, as written"), "abuse folded away");
    page = await open(base, visitor, `/posts/${post}`);
    assert.ok(!page.includes("useless clowns"), "hidden from others");
    page = await open(base, ada, "/notifications");
    assert.ok(page.includes("hid a comment and kept what was useful in it"), "told");

    // Holding: a new comment waits until the mod aid has read it, then goes in.
    await send(base, ada, `${groupAt}/mod-aid/settings`, {
      on: "yes",
      abuse: "hold",
      replies: "off",
      updates: "daily",
    });
    await send(base, bea, `/posts/${post}/comment`, { body: "VERDICT: OK\nLooks great." });
    page = await open(base, visitor, `/posts/${post}`);
    assert.ok(!page.includes("Looks great."), "held at first");
    page = await open(base, bea, `/posts/${post}`);
    assert.ok(page.includes("Waiting for the group&#39;s mod aid to read it."), "writer told");
    await until("the held comment goes in", async () =>
      (await open(base, visitor, `/posts/${post}`)).includes("Looks great."),
    );
  } finally {
    await db.close();
    await rig.stop();
  }
});
