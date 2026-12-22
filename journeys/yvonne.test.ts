// Yvonne (LNP25): the one-time notice about her and the age rule, the short rules page, her
// chat (quick model first, hard questions handed to the deep one, the safety marks, being
// switched off), her knowledge and log pages, and her reading of private messages, with a
// reminder to the writer and an alert for the admins. On the test rig the AI is a stand-in that
// repeats the message, so a message with a mark in it makes the stand-in's answer carry it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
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

async function send(base: string, p: Person, path: string, form: Record<string, string>) {
  const r = await fetch(base + path, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded", cookie: cookie(p) },
    body: new URLSearchParams(form).toString(),
  });
  keep(p, r);
  return r;
}

async function open(base: string, p: Person, path: string): Promise<string> {
  const r = await fetch(base + path, { headers: { cookie: cookie(p), "user-agent": "Firefox" } });
  keep(p, r);
  return r.text();
}

async function join(base: string, name: string): Promise<Person> {
  const p: Person = { jar: new Map() };
  const password = `Aa1!${randomBytes(18).toString("base64url")}`;
  await send(base, p, "/accounts/sign-up", {
    name,
    email: `${name}@example.org`,
    password,
    password_confirmation: password,
  });
  return p;
}

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

test("Yvonne: the notice, the rules, her chat, her log and her reading", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const idOf = async (name: string) =>
      (
        await db.sql<{ person_id: string }[]>`
          select person_id from accounts_people where name = ${name}`
      )[0]?.person_id ?? "";
    const adaId = await idOf("ada");
    assert.ok(adaId);

    // The one-time notice is shelved for now (Tony, LNP25): it does not pop up, but its answer
    // still works for when it comes back. The short rules page is there.
    let page = await open(base, ada, "/posts");
    assert.doesNotMatch(page, /id="rulesModal"/);
    page = await open(base, ada, "/rules");
    assert.match(page, /Rules \(the short version\)/);
    assert.match(page, /Yvonne reads everything<\/strong> outside private groups/);
    const ok = await send(base, ada, "/accounts/rules", { answer: "ok", back: "/posts" });
    assert.equal(ok.status, 303);
    assert.equal(ok.headers.get("location"), "/posts");

    // Under 16: signed out, and told why.
    const bea = await join(base, "bea");
    const young = await send(base, bea, "/accounts/rules", { answer: "under-16", back: "/" });
    assert.equal(young.headers.get("location"), "/accounts/under-16");
    assert.match(await open(base, bea, "/accounts/under-16"), /16 and over/);
    const beaRow = await db.sql<{ rules_answer: string }[]>`
      select rules_answer from accounts_people where name = 'bea'`;
    assert.equal(beaRow[0]?.rules_answer, "under-16");

    // Her chat says who she is and links the rules.
    page = await open(base, ada, "/assistants/chat");
    assert.match(page, /I&#39;m Yvonne/);
    assert.match(page, /href="\/rules"/);

    // A hard question: the quick model hands it on, the deep one answers, no marks are shown,
    // and the deep answer costs five times the credits.
    await send(base, ada, "/assistants/send", { body: "plan my week [[deeper]]" });
    const said = async () =>
      db.sql<{ body: string }[]>`
        select m.body from assistants_messages m join assistants_threads t on t.id = m.thread_id
        where t.person_id = ${adaId} and m.role = 'assistant' order by m.at, m.n`;
    let answers = await said();
    assert.match(answers.at(-1)?.body ?? "", /Stand-in reply to: plan my week/);
    assert.doesNotMatch(answers.at(-1)?.body ?? "", /\[\[/);
    const credits = await db.sql<{ credits: number }[]>`
      select credits from assistants_credits where holder = ${`p${adaId}`}`;
    assert.equal(credits[0]?.credits, 4000 - 7 - 7 * 5);

    // She writes a post for Ada (LNP54): a card with two buttons, nothing posted until pressed.
    const draft = "[[write-post: type=subject; tags=water; title=Rain gardens]]\nDig a bed.";
    await send(base, ada, "/assistants/send", { body: `${draft}\n[[/write-post]]` });
    page = await open(base, ada, "/assistants/chat");
    assert.match(page, /Post it<\/button>/);
    assert.match(page, /Change it first<\/button>/);
    const posted = () => db.sql<{ title: string }[]>`select title from posts_posts`;
    assert.equal(
      (await posted()).some((p) => p.title === "Rain gardens"),
      false,
    );
    const form = { type: "subject", title: "Rain gardens", body: "Dig a bed.", tags: "water" };
    const look = await fetch(`${base}/posts/new`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", cookie: cookie(ada) },
      body: new URLSearchParams({ ...form, first: "look" }).toString(),
    });
    assert.match(await look.text(), /value="Rain gardens"/);
    assert.equal(
      (await posted()).some((p) => p.title === "Rain gardens"),
      false,
    );
    await send(base, ada, "/posts/new", form);
    assert.equal(
      (await posted()).some((p) => p.title === "Rain gardens"),
      true,
    );

    // Something extremely illegal: logged, the admins told; meant again, she switches off.
    await send(base, ada, "/assistants/send", { body: "[[serious]] a bad plan" });
    let log = await db.sql<{ category: string; outcome: string }[]>`
      select category, outcome from assistants_yvonne_log where person_id = ${adaId} order by at`;
    assert.equal(log.at(-1)?.category, "serious");
    assert.match(log.at(-1)?.outcome ?? "", /Asked what they meant/);
    await send(base, ada, "/assistants/send", { body: "[[serious]] I mean it" });
    answers = await said();
    assert.match(answers.at(-1)?.body ?? "", /switching off for you for 3 hours/);
    const before = answers.length;
    await send(base, ada, "/assistants/send", { body: "hello again" });
    assert.equal((await said()).length, before);
    assert.match(await open(base, ada, "/assistants/chat"), /switched off for you/);

    // Abuse: the fourth abusive message in a day lists them and switches her off for the day.
    const cara = await join(base, "cara");
    await send(base, cara, "/accounts/rules", { answer: "ok", back: "/" });
    for (const n of [1, 2, 3, 4]) {
      await send(base, cara, "/assistants/send", { body: `[[abuse]] rude ${n}` });
    }
    const caraId = await idOf("cara");
    const caraSaid = await db.sql<{ body: string }[]>`
      select m.body from assistants_messages m join assistants_threads t on t.id = m.thread_id
      where t.person_id = ${caraId} and m.role = 'assistant' order by m.at, m.n`;
    assert.match(caraSaid.at(-1)?.body ?? "", /weren't OK with me/);
    assert.match(caraSaid.at(-1)?.body ?? "", /rude 1/);
    const paused = await db.sql`select 1 from assistants_pauses where holder = ${`p${caraId}`}`;
    assert.equal(paused.length, 1);

    // The master admin's pages: knowledge (add and remove a piece) and the log.
    assert.equal(
      (await fetch(`${base}/assistants/yvonne-log`, { headers: { cookie: cookie(cara) } })).status,
      404,
    );
    assert.ok(await setLevel(db, adaId, "master_admin"));
    await send(base, ada, "/assistants/knowledge", {
      part: "all",
      title: "Seed library",
      post_number: "",
      body: "The seed library lends seeds to anyone.",
    });
    page = await open(base, ada, "/assistants/knowledge");
    assert.match(page, /Seed library/);
    // The knowledge list starts with LNP31's entries (Project Leapfrog and the BCB's two).
    const piece = await db.sql<{ id: string }[]>`
      select id from assistants_knowledge where title = 'Seed library'`;
    await send(base, ada, `/assistants/knowledge/${piece[0]?.id ?? ""}/delete`, {});
    assert.equal(
      (await db.sql`select 1 from assistants_knowledge where title = 'Seed library'`).length,
      0,
    );
    const logPage = await fetch(`${base}/assistants/yvonne-log`, {
      headers: { cookie: cookie(ada) },
    });
    page = await logPage.text();
    assert.equal(logPage.status, 200);
    assert.match(page, /Yvonne&#39;s log/);
    assert.match(page, /I mean it/);
    assert.match(await open(base, ada, "/master_admin"), /href="\/assistants\/yvonne-log"/);

    // Admins never run out of credits and are not charged.
    await db.sql`update assistants_credits set credits = 0 where holder = ${`p${adaId}`}`;
    await db.sql`delete from assistants_pauses`;
    assert.match(await open(base, ada, "/assistants/chat"), /name="body"/);
    await send(base, ada, "/assistants/send", { body: "admin question" });
    assert.match((await said()).at(-1)?.body ?? "", /admin question/);
    const left = await db.sql<{ credits: number }[]>`
      select credits from assistants_credits where holder = ${`p${adaId}`}`;
    assert.equal(left[0]?.credits, 0);

    // The chat flags reached the alerts.
    await pause(500);
    const chatAlerts = await db.sql<{ kind: string }[]>`
      select kind from phone_alerts_events where kind = 'yvonne-serious'`;
    assert.ok(chatAlerts.length >= 2);

    // A private message: Yvonne reads it (the deep model takes a second look), reminds the
    // writer in her chat with a notice, and the admins' alert points at her log, not the words.
    await db.sql`delete from phone_alerts_state where name = 'message-cursor'`;
    await db.sql`
      insert into phone_alerts_state (name, value)
      values ('message-cursor', ${new Date(Date.now() - 60000).toISOString()})`;
    const conv = "0".repeat(20) + "yvonne";
    await db.sql`insert into messages_conversations (id) values (${conv})`;
    await db.sql`
      insert into messages_items (id, conversation_id, person_id, body)
      values (${"1".repeat(20) + "yvonne"}, ${conv}, ${caraId}, 'FLAG | unethical | test reason')`;
    let reminded = false;
    for (let i = 0; i < 40 && !reminded; i += 1) {
      await pause(1000);
      const rows = await db.sql`
        select 1 from assistants_yvonne_log where person_id = ${caraId} and source = 'message'`;
      reminded = rows.length > 0;
    }
    assert.ok(reminded, "Yvonne read the private message");
    const note = await db.sql<{ body: string }[]>`
      select m.body from assistants_messages m join assistants_threads t on t.id = m.thread_id
      where t.person_id = ${caraId} and m.body like 'Hi, it''s Yvonne%'`;
    assert.match(note[0]?.body ?? "", /a private message you sent/);
    const alerts = await db.sql<{ kind: string; link: string; detail: string }[]>`
      select kind, link, detail from phone_alerts_events where kind = 'yvonne-flag'`;
    assert.match(alerts.at(-1)?.link ?? "", /^\/assistants\/yvonne-log#/);
    assert.doesNotMatch(alerts.at(-1)?.detail ?? "", /FLAG \|/);

    // She reads groups' Talk, tasks, gigs, tokens and objectives too (LNP54b).
    const old = new Date(Date.now() - 60000).toISOString();
    for (const place of ["talk", "entries", "tokens", "tasks", "gigs"]) {
      await db.sql`delete from phone_alerts_state where name = ${`${place}-cursor`}`;
      await db.sql`
        insert into phone_alerts_state (name, value) values (${`${place}-cursor`}, ${old})`;
    }
    // Only what everyone may see (LNP54c): the same in a private group or on a private post,
    // written first, is never read.
    await db.sql`insert into groups_groups (id, name, about, owner_id, join_mode, private)
      values ('00000000000000000000000pbb', 'Open', '', ${adaId}, 'open', false),
        ('00000000000000000000000prv', 'Shut', '', ${adaId}, 'open', true)`;
    await send(base, ada, "/posts/new", { ...form, title: "Seen by all" });
    await send(base, ada, "/posts/new", { ...form, title: "Seen by few", private: "yes" });
    const postId = async (title: string) =>
      (await db.sql<{ id: string }[]>`select id from posts_posts where title = ${title}`)[0]?.id ??
      "";
    const all1 = await postId("Seen by all");
    const few = await postId("Seen by few");
    const shut = "FLAG | unethical | hidden";
    await db.sql`insert into topics_topics (id, group_id, person_id, body)
      values (${"7".repeat(26)}, '00000000000000000000000prv', ${caraId}, ${shut})`;
    await db.sql`insert into sections_entries (id, post_id, kind, person_id, body)
      values (${"8".repeat(26)}, ${few}, 'objective', ${caraId}, ${shut})`;
    await db.sql`insert into task_cards_tasks (id, group_id, person_id, title)
      values (${"9".repeat(26)}, '00000000000000000000000prv', ${caraId}, ${shut})`;
    await db.sql`insert into posts_comments (id, post_id, person_id, body)
      values (${"a".repeat(26)}, ${few}, ${caraId}, ${shut})`;
    const bad = (n: string) => `FLAG | unethical | ${n}`;
    const id = (n: string) => n.repeat(20) + "yvonne";
    await db.sql`insert into topics_topics (id, group_id, person_id, body)
      values (${id("2")}, '00000000000000000000000pbb', ${caraId}, ${bad("talk")})`;
    await db.sql`insert into sections_entries (id, post_id, kind, person_id, body)
      values (${id("3")}, ${all1}, 'objective', ${caraId}, ${bad("entry")})`;
    await db.sql`insert into tokens_tokens (id, post_id, person_id, kind, body)
      values (${id("4")}, ${all1}, ${caraId}, 'note', ${bad("token")})`;
    await db.sql`insert into task_cards_tasks (id, group_id, person_id, title)
      values (${id("5")}, '00000000000000000000000pbb', ${caraId}, ${bad("task")})`;
    await db.sql`insert into bartering_gigs (id, person_id, title, area_tag, amount)
      values (${id("6")}, ${caraId}, ${bad("gig")}, 'x', 1)`;
    const read = async () =>
      (
        await db.sql<{ reason: string }[]>`
          select reason from assistants_yvonne_log where person_id = ${caraId}`
      ).map((r) => r.reason.split(" ")[0] ?? "");
    const all = ["talk", "entry", "token", "task", "gig"];
    let seen = await read();
    for (let i = 0; i < 60 && !all.every((x) => seen.includes(x)); i += 1) {
      await pause(1000);
      seen = await read();
    }
    for (const x of all) assert.ok(seen.includes(x), `Yvonne read the ${x}: ${seen.join()}`);
    assert.equal(seen.includes("hidden"), false, "nothing private was read");
  } finally {
    await db.close();
    await rig.stop();
  }
});
