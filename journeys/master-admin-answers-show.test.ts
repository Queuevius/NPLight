// Opens the master admin Answer page, presses every button (Edit, Approve User) and sends the
// Approve User form, checking the page after each step, as the old site's page did.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";
import { openDatabase } from "../src/core/db/offers.ts";
import { setLevel } from "../src/core/permissions/offers.ts";
import { newId, oldSiteId } from "../src/core/ids/offers.ts";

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

test("the master admin Answer page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");
    const adaId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ada'`
    )[0]?.person_id;
    const beaId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'bea'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, adaId ?? "", "master_admin"));

    // A sign-up Question and Bea's Answer to it, as the old sign-up questionnaire made.
    const questionId = newId();
    await db.sql`
      insert into survey_questionnaire_questions (id, body)
      values (${questionId}, 'Why do you want to join?')
    `;
    const answerId = oldSiteId("answer", 123);
    await db.sql`
      insert into survey_questionnaire_answers (id, person_id, question_id, body)
      values (${answerId}, ${beaId ?? ""}, ${questionId}, 'To help my neighbours')
    `;

    // Only master admins may open it.
    assert.equal(
      (await fetch(`${base}/admin/answers/${answerId}`, { headers: { cookie: cookie(bea) } }))
        .status,
      404,
    );

    // The page shows the person, the question, the id, the body and the times.
    let page = await open(base, ada, `/admin/answers/${answerId}`);
    assert.match(page, /<h1>Show To help my n/);
    assert.match(page, />User</);
    assert.match(page, />ada</);
    assert.match(page, />Question</);
    assert.match(page, />Why do you want to join\?</);
    assert.match(page, />To help my neighbours</);
    assert.match(page, />Created at</);
    assert.match(page, />Updated at</);

    // The Edit link goes to the old edit address, and Approve User is a form.
    assert.match(page, new RegExp(`href="/master_admin/answers/${answerId}/edit"`));
    assert.match(page, new RegExp(`action="/admin/answers/${answerId}/approve_user"`));
    assert.match(page, />Approve User</);

    // Pressing Approve User marks the person approved and comes back with a note.
    const to = await send(base, ada, `/admin/answers/${answerId}/approve_user`, {});
    assert.match(decodeURIComponent(to), /Confirmation link has been sent on user email/);
    page = await open(base, ada, to);
    assert.match(page, /Confirmation link has been sent on user email/);
    assert.match(page, /<button type="button" class="button" disabled>Approve User<\/button>/);
    assert.doesNotMatch(page, new RegExp(`action="/admin/answers/${answerId}/approve_user"`));

    // The old address opens the same page here.
    const old = await fetch(`${base}/master_admin/answers/123`, {
      headers: { cookie: cookie(ada) },
      redirect: "manual",
    });
    assert.equal(old.status, 303);
    assert.equal(old.headers.get("location"), `/admin/answers/${answerId}`);
  } finally {
    await db.close();
    await rig.stop();
  }
});
