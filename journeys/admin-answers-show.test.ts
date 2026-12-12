// Opens the admin Answers show page, presses every button (Edit Answer, Destroy) and sends
// every form, checking the page after each step, as the old site's did.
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

test("the admin Answers show page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    // The admins' question, and one person answering it.
    await db.sql`insert into survey_questions (id, body) values ('q0000000000000000000000001', 'How easy is posting?')`;
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");
    await send(base, bea, "/survey", {
      q0: "q0000000000000000000000001",
      pick0: "",
      comment0: "Bea says it is hard",
      back: "/posts",
    });
    const adaId =
      (
        await db.sql<
          { id: string }[]
        >`select person_id as id from accounts_people where name = 'ada'`
      )[0]?.id ?? "";
    assert.ok(await setLevel(db, adaId, "admin"));
    const answerId = (await db.sql<{ id: string }[]>`select id from survey_answers`)[0]?.id ?? "";

    // The old address opens this page.
    let page = await open(base, ada, `/admin/answers/${answerId}`);
    assert.match(page, /<h1>Show Answer /);
    assert.match(page, />Id</);
    assert.match(page, />User</);
    assert.match(page, />Question</);
    assert.match(page, />Body</);
    assert.match(page, /How easy is posting\?/);
    assert.match(page, /Bea says it is hard/);
    assert.match(page, /Edit Answer/);
    assert.match(page, /Destroy/);

    // The Edit Answer button points at the old address (its page is not built here yet).
    assert.match(page, new RegExp(`href="/admin/answers/${answerId}/edit"`));

    // Destroy removes the answer and comes back to the list with the old notice.
    const to = await send(base, ada, `/admin/answers/${answerId}/destroy`, {});
    assert.match(decodeURIComponent(to), /Answer was successfully destroyed/);
    page = await open(base, ada, "/admin/answers");
    assert.doesNotMatch(page, /Bea says it is hard/);
    assert.equal(
      (await db.sql<{ n: number }[]>`select count(*)::int as n from survey_answers`)[0]?.n,
      0,
    );

    // An ordinary person cannot open the page.
    const denied = await fetch(`${base}/admin/answers/${answerId}`, {
      headers: { cookie: cookie(bea) },
    });
    assert.equal(denied.status, 404);
  } finally {
    await db.close();
    await rig.stop();
  }
});
