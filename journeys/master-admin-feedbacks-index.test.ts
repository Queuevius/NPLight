// Opens the master admin Feedbacks list, presses every button and sends every form, and checks
// the page after each step, as the old site's Administrate index for Feedback did.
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

test("the master admin Feedbacks list works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    // The admins' questions, then two people save the survey: two feedbacks.
    await db.sql`insert into survey_questions (id, body) values ('q0000000000000000000000001', 'How easy is posting?')`;
    await db.sql`insert into survey_options (id, question_id, body) values
      ('p0000000000000000000000001', 'q0000000000000000000000001', 'Easy'),
      ('p0000000000000000000000002', 'q0000000000000000000000001', 'Hard')`;
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");
    await send(base, ada, "/survey", {
      q0: "q0000000000000000000000001",
      pick0: "p0000000000000000000000001",
      comment0: "Fine",
      back: "/posts",
    });
    await send(base, bea, "/survey", {
      q0: "q0000000000000000000000001",
      pick0: "p0000000000000000000000002",
      comment0: "Slow",
      back: "/posts",
    });

    // Not for everyone: a plain person cannot open it.
    assert.equal(
      (await fetch(`${base}/admin/feedbacks`, { headers: { cookie: cookie(bea) } })).status,
      404,
    );

    // Make ada a master admin.
    const adaId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ada'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, adaId ?? "", "master_admin"));

    // The old address opens the page here.
    let page = await open(base, ada, "/master_admin/feedbacks");
    assert.match(page, /<h1>Feedbacks<\/h1>/);
    assert.match(page, />User</);
    assert.match(page, />Created at</);
    assert.match(page, />Updated at</);
    assert.match(page, />ada<\/a><\/td>/);
    assert.match(page, />bea<\/a><\/td>/);

    // Each row links to its own page.
    const ids = [
      ...new Set(
        [...page.matchAll(/href="\/admin\/feedbacks\/([0-9a-z]{26})"/g)].map((m) => m[1] ?? ""),
      ),
    ];
    assert.equal(ids.length, 2, "two feedbacks listed");
    page = await open(base, ada, `/admin/feedbacks/${ids[0]}`);
    assert.match(page, /Show Feedback #/);
    assert.match(page, />ada<\/dd>/);

    // Destroy on the show page removes the feedback and returns to the list.
    let to = await send(base, ada, `/admin/feedbacks/${ids[0]}/destroy`, {});
    assert.match(decodeURIComponent(to), /Feedback was successfully destroyed\./);
    page = await open(base, ada, "/admin/feedbacks");
    assert.doesNotMatch(page, />ada<\/a><\/td>/);
    assert.match(page, />bea<\/a><\/td>/);

    // Destroy on the list row removes the other one too.
    to = await send(base, ada, `/admin/feedbacks/${ids[1]}/destroy`, {});
    assert.match(decodeURIComponent(to), /Feedback was successfully destroyed\./);
    page = await open(base, ada, "/admin/feedbacks");
    assert.doesNotMatch(page, />bea<\/a><\/td>/);
    const left = await db.sql<{ n: number }[]>`select count(*) as n from survey_feedbacks`;
    assert.equal(Number(left[0]?.n), 0, "both feedbacks gone");
  } finally {
    await db.close();
    await rig.stop();
  }
});
