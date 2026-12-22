// Private groups (LNP54c). Tony: "that way housemates and orgs can use our features without havin
// to run their own instance or expose their data to strangers. Yvonne shouldn't even be able to
// see private stuff unless it's working with a user who has access." Hana's household group, its
// post, Talk and task, looked for by a stranger, a visitor and Yvonne; then an invitation, a
// leaving, going public and private again, and the group being removed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";
import { openDatabase } from "../src/core/db/offers.ts";
import { setLevel } from "../src/core/permissions/offers.ts";

type Person = { id: string; jar: Map<string, string> };

test("a private group is seen only by its members and the admins", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  // Built code: rooms can't be read straight from their source here.
  const built = "../dist/rooms/groups/offers.js";
  const groups = (await import(built)) as {
    groupBrief(d: typeof db, actor: object, id: string): Promise<string>;
  };
  const builtTasks = "../dist/rooms/task-cards/offers.js";
  const tasks = (await import(builtTasks)) as {
    openTasks(d: typeof db, most: number, actor: object): Promise<{ title: string }[]>;
  };
  const headers = (p: Person | null) => ({
    cookie: p === null ? "" : [...p.jar].map(([k, v]) => `${k}=${v}`).join("; "),
  });
  const send = async (p: Person, path: string, form: Record<string, string> = {}) => {
    const r = await fetch(base + path, {
      method: "POST",
      redirect: "manual",
      headers: { ...headers(p), "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(form).toString(),
    });
    for (const line of r.headers.getSetCookie()) {
      const pair = line.split(";")[0] ?? "";
      const at = pair.indexOf("=");
      if (at > 0) p.jar.set(pair.slice(0, at), pair.slice(at + 1));
    }
    return { status: r.status, to: r.headers.get("location") ?? "" };
  };
  const open = async (p: Person | null, path: string, accept = "text/html") => {
    const r = await fetch(base + path, { headers: { ...headers(p), accept } });
    return { status: r.status, page: await r.text() };
  };
  const join = async (name: string): Promise<Person> => {
    const p: Person = { id: "", jar: new Map() };
    const password = `Aa1!${randomBytes(18).toString("base64url")}`;
    await send(p, "/accounts/sign-up", { name, email: `${name}@example.org`, password });
    const row = (await db.sql`select person_id from accounts_people where name = ${name}`)[0];
    p.id = String(row?.["person_id"]);
    return p;
  };
  try {
    const hana = await join("hana");
    const hugo = await join("hugo");
    const sam = await join("sam");
    const max = await join("max");
    assert.ok(await setLevel(db, max.id, "admin"));

    // Everything of the household's holds the word quokka.
    const about = { name: "Quokka house", about: "quokka chores", join: "open", private: "yes" };
    const made = await send(hana, "/groups/new", about);
    const id = /groups\/([0-9a-z]{26})/.exec(made.to)?.[1] ?? "";
    assert.notEqual(id, "");
    const wiki = { type: "subject", parent: "", layer: "", tags: "kelp" };
    const pub = await send(hana, "/posts/new", { ...wiki, title: "Open garden", body: "all" });
    await send(hana, "/groups/act-as", { group: id });
    // Speaking as the group in public never shows its name.
    await send(hana, `${pub.to}/comment`, { body: "hello all" });
    const post = await send(hana, "/posts/new", { ...wiki, title: "Quokka rota", body: "quokka" });
    const problem = await send(hana, "/posts/new", {
      ...wiki,
      type: "problem",
      subject_id: post.to.split("/").pop() ?? "",
      title: "Quokka mess",
      body: "quokka",
    });
    await send(hana, "/groups/act-as", { group: "" });
    await send(hana, `/topics/${id}/add`, { body: "quokka talk" });
    await send(hana, `/task-cards/new/${id}`, { title: "quokka task", hours: "1" });
    const task = String((await db.sql`select id from task_cards_tasks`)[0]?.["id"] ?? "");
    assert.notEqual(task, "");
    // No AI reads it until the people who run it say so: its mod aid starts off.
    const aid = await db.sql`select turned_on from groups_aids where group_id = ${id}`;
    assert.equal(aid[0]?.["turned_on"], false);
    const inside = await open(hana, `/groups/${id}`);
    for (const word of [/Quokka rota/, /quokka talk/, /quokka task/, /Private: only members/])
      assert.match(inside.page, word);

    const places = [
      `/groups/${id}`,
      `/groups/${id}/logo`,
      `/groups/${id}/notifications`,
      `/groups/${id}/mod-aid`,
      `/groups/${id}/mod-aid/instructions`,
      `/groups/new?layer_of=${id}`,
      "/groups",
      "/groups?q=quok",
      post.to,
      problem.to,
      pub.to,
      `/task-cards/${task}`,
      `/task-cards/new?group=${id}`,
      "/posts",
      "/posts?q=quok",
      "/posts?tag=kelp",
      "/posts/activities",
      "/posts/by/hana",
      "/posts/new?type=problem",
      "/notifications",
    ];
    const nobodyFinds = async (who: Person | null, when: string) => {
      for (const place of places) {
        const { page } = await open(who, place);
        assert.doesNotMatch(page, /quokka/i, `${when}: ${place}`);
      }
    };
    await nobodyFinds(sam, "a stranger");
    await nobodyFinds(null, "a visitor");
    assert.equal((await open(null, post.to, "application/activity+json")).status, 200);
    const outside = (await open(null, post.to, "application/activity+json")).page;
    assert.doesNotMatch(outside, /quokka/i, "other servers get nothing");
    for (const [path, form] of [
      [`/groups/${id}/join`, {}],
      [`/groups/${id}/flag`, { reason: "x" }],
      [`/topics/${id}/add`, { body: "hi" }],
      [`/task-cards/new/${id}`, { title: "x", hours: "1" }],
      [`/task-cards/${task}/comment`, { body: "hi" }],
    ] as [string, Record<string, string>][])
      assert.equal((await send(sam, path, form)).status, 404, path);

    // Yvonne sees it only with the eyes of the person she is helping.
    const as = (p: Person | null) => ({
      personId: p?.id ?? null,
      level: p === null ? "visitor" : "person",
      throughAssistant: true,
    });
    assert.match(await groups.groupBrief(db, as(hana), id), /quokka talk/);
    assert.equal(await groups.groupBrief(db, as(sam), id), "");
    assert.equal(await groups.groupBrief(db, as(null), id), "");
    const listed = async (p: Person) =>
      (await tasks.openTasks(db, 8, as(p))).some((t) => t.title === "quokka task");
    assert.equal(await listed(hana), true);
    assert.equal(await listed(sam), false);

    // By invitation: Hugo sees only the question, then everything.
    await send(hana, `/groups/${id}/invite/${hugo.id}`);
    let page = (await open(hugo, `/groups/${id}`)).page;
    assert.match(page, /You're invited|You&#39;re invited/);
    assert.doesNotMatch(page, /quokka talk/);
    assert.equal((await open(hugo, `/task-cards/${task}`)).status, 404);
    await send(hugo, `/groups/${id}/accept-invite`);
    assert.match((await open(hugo, `/groups/${id}`)).page, /quokka talk/);
    assert.match((await open(hugo, post.to)).page, /Quokka rota/);

    // Having tracked and left, he hears and sees nothing more.
    const number = post.to.split("/").pop() ?? "";
    await send(hugo, `/notifications/track/${number}`, { edits: "yes", related: "yes" });
    await send(hugo, `/groups/${id}/leave`);
    await send(hana, `${post.to}/edit`, { title: "Quokka secret", body: "new", tags: "" });
    assert.doesNotMatch((await open(hugo, "/notifications")).page, /secret/);
    assert.equal((await open(hugo, `/groups/${id}`)).status, 404);

    // Admins see it. Made public, everyone does; private again, nobody.
    assert.match((await open(max, `/groups/${id}`)).page, /quokka talk/);
    await send(hana, `/groups/${id}/edit`, { name: "Quokka house", about: "x", join: "open" });
    assert.match((await open(sam, `/groups/${id}`)).page, /quokka talk/);
    assert.match((await open(null, post.to)).page, /Quokka secret/);
    await send(hana, `/groups/${id}/edit`, about);
    await nobodyFinds(sam, "private again");

    // Removed: its posts stay with their writer only.
    await send(hana, `/groups/${id}/delete`);
    assert.match((await open(hana, post.to)).page, /Quokka secret/);
    await nobodyFinds(sam, "after it is removed");
  } finally {
    await db.close();
    await rig.stop();
  }
});
