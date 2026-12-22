// Private posts stay private (LNP54b). Tony: "admins and master_admin can see them, as well as AI
// set to monitor the site for illegal or highly unethical stuff too." Ada's private Subject, with
// a Problem, an Idea, comments and a task under it, looked for by a stranger, a visitor and
// other servers everywhere posts show; nobody else sees a word, gets a notice, or can act on it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";
import { openDatabase } from "../src/core/db/offers.ts";
import { setLevel } from "../src/core/permissions/offers.ts";

type Person = { jar: Map<string, string> };

test("a private post is seen only by its people and the admins", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  const headers = (p: Person | null) => ({
    cookie: p === null ? "" : [...p.jar].map(([k, v]) => `${k}=${v}`).join("; "),
  });
  const send = async (p: Person, path: string, form: Record<string, string>) => {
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
    return r.text();
  };
  const join = async (name: string): Promise<Person> => {
    const p: Person = { jar: new Map() };
    const password = `Aa1!${randomBytes(18).toString("base64url")}`;
    await send(p, "/accounts/sign-up", { name, email: `${name}@example.org`, password });
    return p;
  };
  const post = async (p: Person, form: Record<string, string>) => {
    const made = await send(p, "/posts/new", { parent: "", layer: "", tags: "kelp", ...form });
    return made.to.split("/").pop() ?? "";
  };
  try {
    const ada = await join("ada");
    const sam = await join("sam");
    const cora = await join("cora");
    const max = await join("max");
    const maxId = (await db.sql`select person_id from accounts_people where name = 'max'`)[0];
    assert.ok(await setLevel(db, String(maxId?.["person_id"]), "admin"));

    // Everything of Ada's holds the word zebrafish.
    const top = await post(ada, {
      type: "subject",
      title: "Zebrafish plan",
      body: "zebrafish one",
      private: "yes",
    });
    const problem = await post(ada, {
      type: "problem",
      subject_id: top,
      title: "Zebrafish problem",
      body: "zebrafish two",
    });
    const idea = await post(ada, {
      type: "idea",
      problem_id: problem,
      title: "Zebrafish idea",
      body: "zebrafish three",
    });
    for (const n of [top, problem, idea]) {
      assert.match(await open(ada, `/posts/${n}`), /zebrafish/, "Ada sees her own");
      await send(ada, `/posts/${n}/comment`, { body: "zebrafish comment" });
    }
    const task = { title: "zebrafish task", description: "zebrafish work", priority: "Casual" };
    await send(ada, `/task-cards/post/${top}/new`, { ...task, hours: "1" });
    const taskId = String((await db.sql`select id from task_cards_tasks`)[0]?.["id"] ?? "");
    assert.notEqual(taskId, "", "Ada's task is kept");
    assert.match(await open(ada, `/task-cards/${taskId}`), /zebrafish/);

    // Nobody else finds a word of it, wherever posts, comments and tasks show.
    const places = [
      ...[top, problem, idea].flatMap((n) => [
        `/posts/${n}`,
        `/posts/${n}/edit`,
        `/posts/${n}/layer?kind=expert`,
        `/posts/${n}/map`,
        `/versions/of/${n}`,
      ]),
      `/posts/${top}/problems`,
      `/posts/${problem}/ideas`,
      "/posts",
      "/posts?post_type=subject",
      "/posts?post_type=problem",
      "/posts?post_type=idea",
      "/posts?search=zebra",
      "/posts?tag=kelp",
      "/posts/by/ada",
      "/posts/activities",
      "/posts/feed",
      "/posts/wall",
      "/posts/new?type=problem",
      `/posts/new?type=problem&parent=${top}`,
      "/notifications",
      `/task-cards/${taskId}`,
      `/task-cards/${taskId}/edit`,
      "/task-cards/new",
      `/task-cards/new?post=${top}`,
      "/network",
      "/users/ada/outbox",
    ];
    for (const who of [sam, null])
      for (const place of places) {
        // The search word itself may be repeated on the page; only Ada's longer word counts.
        const page = await open(who, place);
        assert.doesNotMatch(page, /zebrafish/i, `${who === null ? "a visitor" : "Sam"}: ${place}`);
      }
    for (const n of [top, problem, idea])
      assert.doesNotMatch(await open(null, `/posts/${n}`, "application/activity+json"), /zebra/i);

    // A stranger who guesses its number can't track, rate, comment, or add a task.
    for (const [path, form] of [
      [`/notifications/track/${top}`, { edits: "yes", layers: "yes", related: "yes" }],
      [`/reactions/${top}/like`, {}],
      [`/reactions/vyybe/post/${top}/updoot`, {}],
      [`/posts/${top}/comment`, { body: "hello" }],
      [`/task-cards/post/${top}/new`, { title: "x", hours: "1", priority: "Casual" }],
      [`/task-cards/${taskId}/comment`, { body: "hello" }],
    ] as [string, Record<string, string>][])
      assert.equal((await send(sam, path, form)).status, 404, path);

    // Someone who tracked a post while it was public hears nothing once it is private.
    const later = await post(ada, { type: "subject", title: "Harbor", body: "open now" });
    await send(cora, `/notifications/track/${later}`, { edits: "yes", related: "yes" });
    const edit = (title: string, more = {}) =>
      send(ada, `/posts/${later}/edit`, { title, body: "words", tags: "", ...more });
    await edit("Harbor two");
    assert.match(await open(cora, "/notifications"), /Harbor/, "she hears of a public edit");
    await db.sql`update posts_posts set private = true where number = ${later}`;
    await edit("Quiet marmot", { private: "yes" });
    await send(ada, `/posts/${later}/comment`, { body: "just us" });
    assert.doesNotMatch(await open(cora, "/notifications"), /marmot/i);

    // Admins see it, as Tony said.
    assert.match(await open(max, `/posts/${top}`), /zebrafish one/);
    assert.match(await open(max, `/task-cards/${taskId}`), /zebrafish task/);

    // Every post has the Vyybe Meter now, wiki posts too.
    assert.match(await open(ada, `/posts/${top}`), /class="vyybe-meter"/);
    for (const n of [problem, idea])
      assert.match(await open(ada, `/posts/${n}`), /class="vyybe-meter"/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
