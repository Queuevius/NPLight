// Opens the master admin Answers page, checks its columns and the answers it shows, presses
// each Destroy, and checks the page after each step, as the old master admin Answers list did.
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

test("the master admin Answers page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    // The admins' questions (the old site's master admin writes these).
    await db.sql`insert into survey_questions (id, body) values ('q0000000000000000000000001', 'How easy is posting?')`;
    await db.sql`insert into survey_options (id, question_id, body) values
      ('p0000000000000000000000001', 'q0000000000000000000000001', 'Easy'),
      ('p0000000000000000000000002', 'q0000000000000000000000001', 'Hard')`;
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");

    // Two people send the survey; one picks an answer and leaves a comment.
    await send(base, ada, "/survey", {
      q0: "q0000000000000000000000001",
      pick0: "p0000000000000000000000002",
      comment0: "The editor is slow on my phone",
      back: "/posts",
    });
    await send(base, bea, "/survey", {
      q0: "q0000000000000000000000001",
      pick0: "p0000000000000000000000001",
      comment0: "",
      back: "/posts",
    });

    // Not for everyone.
    assert.equal(
      (await fetch(base + "/admin/answers", { headers: { cookie: cookie(bea) } })).status,
      404,
    );
    const adaId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ada'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, adaId ?? "", "master_admin"));

    // The old address opens the page here.
    const viaOld = await fetch(base + "/master_admin/answers", {
      headers: { cookie: cookie(ada) },
    });
    assert.equal(viaOld.status, 200);
    assert.match(await viaOld.text(), /<h1>Answers<\/h1>/);

    // The list: Id, User, Question, Answer, Comment, Created at, newest first.
    let page = await open(base, ada, "/admin/answers");
    assert.match(page, /<h1>Answers<\/h1>/);
    assert.match(page, />User</);
    assert.match(page, />Question</);
    assert.match(page, />Answer</);
    assert.match(page, />Comment</);
    assert.match(page, />Created at</);
    assert.match(page, /How easy is posting\?/);
    assert.match(page, /Hard/);
    assert.match(page, /The editor is slow on my phone/);
    assert.match(page, /Easy/);
    const names = [...page.matchAll(/<td>(ada|bea)<\/td>/g)].map((m) => m[1]);
    assert.deepEqual(names, ["bea", "ada"], "newest first");

    // Destroy on one answer removes it and says so.
    const ids = [...page.matchAll(/action="\/admin\/answers\/([0-9a-z]{26})\/destroy"/g)].map(
      (m) => m[1] ?? "",
    );
    assert.equal(ids.length, 2);
    const to = await send(base, ada, `/admin/answers/${ids[0]}/destroy`, {});
    assert.match(decodeURIComponent(to), /Answer was successfully destroyed\./);
    page = await open(base, ada, "/admin/answers");
    assert.doesNotMatch(page, /Easy/);
    assert.match(page, /Hard/);

    // Destroy the last one; the list is empty.
    await send(base, ada, `/admin/answers/${ids[1]}/destroy`, {});
    page = await open(base, ada, "/admin/answers");
    assert.doesNotMatch(page, /How easy is posting\?/);
    const left = await db.sql<{ n: number }[]>`select count(*)::int as n from survey_answers`;
    assert.equal(left[0]?.n, 0);
  } finally {
    await db.close();
    await rig.stop();
  }
});
