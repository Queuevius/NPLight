// Tasks on Idea and Subject posts (LNP45c): anyone signed in adds one (the basics, with the rest
// under Advanced features), takes it on, lets it go or marks it done; the post's writer runs
// them; Yvonne adds one for the person she's talking with and takes them to it.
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
  // The one-time notice about Yvonne comes first; tutorials wait until it is answered.
  await send(base, p, "/accounts/rules", { answer: "ok", back: "/" });
  return p;
}

test("Idea and Subject posts have tasks people take on, and Yvonne writes them", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");
    const to = await send(base, ada, "/posts/new", {
      type: "subject",
      title: "Tool library",
      body: "Lending tools to neighbors.",
      tags: "tools",
    });
    assert.match(to, /^\/posts\//);
    const number = to.replace(/^\/posts\//, "").replace(/[?#].*$/, "");
    const postId =
      (await db.sql<{ id: string }[]>`select id from posts_posts where number = ${number}`)[0]
        ?.id ?? "";
    let page = await open(base, bea, `/posts/${number}`);
    assert.match(page, /id="tasks"/, "a Tasks section");
    assert.match(page, /No tasks yet/);
    assert.match(page, /Advanced features/, "the extras are folded away");

    // Bea adds one with only a title and a few words; a place typed in words.
    let back = await send(base, bea, `/task-cards/post/${postId}/new`, {
      title: "Ask the library about a room",
      description: "Tuesdays work best.",
      place: "Portland",
      hours: "1.0",
      priority: "Casual",
    });
    const taskId = /#task-([0-9a-z]{26})$/.exec(back)?.[1] ?? "";
    assert.ok(taskId !== "", "back on the post at the task");
    page = await open(base, ada, `/posts/${number}`);
    assert.match(page, /Ask the library about a room/);
    assert.match(page, /Open: needs someone/);
    assert.match(page, /<h3>Available<\/h3>/, "a tab for each kind");
    assert.match(page, /<h3>Under Progress<\/h3>/);
    assert.match(page, /<h3>Completed<\/h3>/);
    assert.match(page, /Checkback Date/);
    assert.match(page, /Portland/);

    // Ada takes it on, then Bea (its writer) can't take it; Ada marks it done.
    await send(base, ada, `/task-cards/${taskId}/take`, {});
    page = await open(base, bea, `/posts/${number}`);
    assert.match(page, /ada is on it/);
    back = await send(base, bea, `/task-cards/${taskId}/take`, {});
    assert.match(back, /note=/, "already taken");
    await send(base, ada, `/task-cards/${taskId}/finish`, {});
    page = await open(base, bea, `/task-cards/${taskId}`);
    assert.match(page, /ada did it\./);
    assert.match(page, /Back to the post/);

    // Ada wrote the post, so she may change Bea's task; a stranger may not.
    const cid = await join(base, "cid");
    back = await send(base, cid, `/task-cards/${taskId}/edit`, { title: "Changed by Cid" });
    assert.equal(back, `/task-cards/${taskId}`, "Cid is sent away");
    await send(base, ada, `/task-cards/${taskId}/edit`, {
      title: "Ask the library about a room on Tuesdays",
      place: "Portland",
      hours: "2",
      priority: "Pressing",
    });
    page = await open(base, bea, `/posts/${number}`);
    assert.match(page, /on Tuesdays/);
    assert.match(page, /Pressing/);

    // Yvonne, on the post, adds a task for Bea and takes her to it.
    const sent = await send(base, bea, "/assistants/send", {
      body: "Sure.\n[[task]]\ntitle: Make a sign-up sheet\nwhat: Names and tools\n[[/task]]",
      sidebar: "false",
      thread: "",
      post: number,
    });
    page = await open(base, bea, sent.replace("#end", ""));
    assert.match(
      page,
      /I added the task &quot;Make a sign-up sheet&quot;\.|I added the task "Make a sign-up sheet"\./,
    );
    assert.match(page, /Take me there/);
    page = await open(base, ada, `/posts/${number}`);
    assert.match(page, /Make a sign-up sheet/);
    const made = await db.sql<{ person_id: string }[]>`
      select person_id from task_cards_tasks where title = 'Make a sign-up sheet'`;
    assert.equal(made.length, 1, "saved once, as Bea");

    // LNP46d: Yvonne moves it along for those who may: Bea wrote it, so she can give it to Ada
    // by name, set a checkback date and a map pin, then mark it Available again (Ada went quiet).
    const signId =
      (
        await db.sql<{ id: string }[]>`
        select id from task_cards_tasks where title = 'Make a sign-up sheet'`
      )[0]?.id ?? "";
    const yv = async (who: typeof bea, body: string) =>
      send(base, who, "/assistants/send", { body, sidebar: "false", thread: "", post: number });
    await yv(
      bea,
      `[[task-edit: ${signId}]]\nassign: ada\ncheckback: 2027-02-01\npin: 45.52, -122.68\n[[/task-edit]]`,
    );
    let row = (
      await db.sql<{ assignee_id: string | null; status: string; lat: number | null }[]>`
        select assignee_id, status, lat from task_cards_tasks where id = ${signId}`
    )[0];
    assert.ok(row?.assignee_id !== null && row?.status === "Under Progress", "given to Ada");
    assert.equal(row?.lat, 45.52, "pinned");
    await yv(bea, `[[task-edit: ${signId}]]\nstate: available\n[[/task-edit]]`);
    row = (
      await db.sql<{ assignee_id: string | null; status: string; lat: number | null }[]>`
        select assignee_id, status, lat from task_cards_tasks where id = ${signId}`
    )[0];
    assert.ok(row?.assignee_id === null && row?.status === "Available Tasks", "open again");
    // Cid volunteers through Yvonne and takes it on; he can't give it to someone else.
    const cid2 = await join(base, "cid2");
    await yv(cid2, `[[task-edit: ${signId}]]\nassign: me\n[[/task-edit]]`);
    page = await open(base, ada, `/posts/${number}`);
    assert.match(page, /cid2 is on it/);
    const said = await yv(cid2, `[[task-edit: ${signId}]]\nassign: ada\n[[/task-edit]]`);
    assert.match(await open(base, cid2, said.replace("#end", "")), /couldn(&#39;|')t change/);
    await yv(cid2, `[[task-edit: ${signId}]]\nstate: complete\n[[/task-edit]]`);
    page = await open(base, ada, `/posts/${number}`);
    assert.match(page, /tkc tkc-done/);

    // Problems have no Tasks section.
    const problem = await send(base, ada, "/posts/new", {
      type: "problem",
      subject_id: postId,
      title: "No room yet",
      body: "We need a place.",
    });
    page = await open(base, ada, problem.replace(/[?#].*$/, ""));
    assert.doesNotMatch(page, /id="tasks"/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
