// Uses the old Activities page (/activities) and the old My Gigs page for accepted gigs
// (/gigs/my_accepted), both built as their old code meant (the old pages showed an error):
// who created, commented on or shared a post, Like from the page, and the gigs accepted.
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

test("Activities and My Gigs (accepted) work as their old code meant", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const ben = await join(base, "ben");
    const [row] = await db.sql<
      { person_id: string }[]
    >`select person_id from accounts_people where name = 'ben'`;
    const benId = row?.person_id ?? "";

    // Activities: sign in first.
    let r = await fetch(base + "/activities", { redirect: "manual" });
    assert.match(r.headers.get("location") ?? "", /^\/accounts\/sign-in(\?|$)/);

    // Ada writes a post; Ben comments on it and shares it.
    const to = await send(base, ada, "/posts/new", {
      type: "subject",
      title: "Community gardens",
      body: "Land for growing food",
      tags: "garden",
    });
    const number = to.split("/").pop() ?? "";
    const [post] = await db.sql<
      { id: string }[]
    >`select id from posts_posts where number = ${number}`;
    const postId = post?.id ?? "";
    await send(base, ben, `/posts/${number}/comment`, { body: "I can help dig" });
    await send(base, ben, `/reactions/${postId}/share`, {});

    let page = await open(base, ben, "/activities");
    assert.match(page, /<b>Recent<\/b>/);
    assert.match(page, /<b>ben<\/b> shared <a href="\/posts\/[0-9a-z]+">Community gardens<\/a>/);
    assert.match(
      page,
      /<b>ben<\/b> commented on <a href="\/posts\/[0-9a-z]+#entry-[0-9a-z]+">Community gardens/,
    );
    assert.match(page, /I can help dig/);
    assert.match(page, /<b>ada<\/b> wrote a new Subject: <a href="\/posts\/[0-9a-z]+">Community/);
    assert.match(page, /\d\d\/\d\d\/\d{4} [ \d]\d:\d\d [AP]M/);
    // Each line shows its new words and which part they are.
    assert.match(page, /<b>Comment: <\/b>I can help dig/);
    assert.match(page, /<b>Subject text: <\/b>Land for growing food/);

    // An edit shows the words it added.
    await send(base, ada, `/posts/${number}/edit`, {
      type: "subject",
      title: "Community gardens",
      body: "<p>Land for growing food. Seeds are free at the library.</p>",
      tags: "garden",
    });
    page = await open(base, ben, "/activities");
    assert.match(page, /<b>ada<\/b> edited <a href="\/posts\/[0-9a-z]+">Community gardens/);
    assert.match(page, /<b>Added: <\/b>Seeds are free at the library\./);

    // A problem added to the post says so, and leads to the problem.
    const idea = await send(base, ada, "/posts/new", {
      type: "problem",
      subject_id: postId,
      title: "No land nearby",
      body: "Lots are taken",
    });
    page = await open(base, ben, "/activities");
    assert.match(idea, /^\/posts\//);
    assert.match(page, /<b>ada<\/b> added a problem to <a href="\/posts\/[0-9a-z]+">Community/);

    // My Gigs: none accepted, then the one Ben accepted.
    page = await open(base, ben, "/gigs/my_accepted");
    assert.match(page, /<b>My Gigs<\/b>/);
    assert.match(page, /You have not accepted any gig yet/);
    await db.sql`
      insert into bartering_gigs (id, person_id, title, area_tag, body, amount)
      values ('gigone', ${benId}, 'Fix a bike', 'Portland', 'Flat tyre', 1)
    `;
    await db.sql`insert into bartering_workers (gig_id, person_id) values ('gigone', ${benId})`;
    page = await open(base, ben, "/gigs/my_accepted");
    assert.doesNotMatch(page, /You have not accepted any gig yet/);
    assert.match(page, /href="\/bartering\/gigs\/gigone"[^>]*>\s*Fix a bike/);
    assert.match(page, /Author: ben/);
    r = await fetch(base + "/gigs/my_accepted", { redirect: "manual" });
    assert.match(r.headers.get("location") ?? "", /^\/accounts\/sign-in(\?|$)/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
