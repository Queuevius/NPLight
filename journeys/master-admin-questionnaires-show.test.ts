// Opens the master admin Questionnaire show page, presses every button and sends every form,
// and checks the page after each step, as the old site's Administrate show for Questionnaire did.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";
import { openDatabase } from "../src/core/db/offers.ts";
import { setLevel } from "../src/core/permissions/offers.ts";
import { oldSiteId } from "../src/core/ids/offers.ts";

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

test("the master admin Questionnaire show page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    // One questionnaire, as an admin would have written it. Its ID comes from the old number,
    // so the old address finds it.
    const qid = oldSiteId("questionnaire", "1");
    await db.sql`insert into survey_questionnaires (id, name, description) values
      (${qid}, 'Posting survey', 'How easy is posting?')`;
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");

    // Not for everyone: a plain person cannot open it.
    assert.equal(
      (
        await fetch(`${base}/admin/questionnaires/${qid}`, {
          headers: { cookie: cookie(bea) },
        })
      ).status,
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
    let page = await open(base, ada, "/master_admin/questionnaires/1");
    assert.match(page, /<h1>Show Questionnaire #/);
    assert.match(page, />Name</);
    assert.match(page, />Posting survey</);
    assert.match(page, />Description</);
    assert.match(page, />How easy is posting\?</);
    assert.match(page, />Created at</);
    assert.match(page, />Updated at</);
    assert.match(page, /Edit Questionnaire #/);
    assert.match(page, />Destroy</);

    // The Edit button points at the edit form (not built yet), as the old page has it.
    assert.match(page, /href="\/admin\/questionnaires\/[0-9a-z]{26}\/edit"/);

    // Destroy removes the questionnaire and returns to the Master Admin Area with the notice.
    const to = await send(base, ada, `/admin/questionnaires/${qid}/destroy`, {});
    assert.match(decodeURIComponent(to), /Questionnaire was successfully destroyed\./);
    const left = await db.sql<{ n: number }[]>`select count(*) as n from survey_questionnaires`;
    assert.equal(Number(left[0]?.n), 0, "the questionnaire is gone");

    // The page is gone too.
    assert.equal(
      (
        await fetch(`${base}/admin/questionnaires/${qid}`, {
          headers: { cookie: cookie(ada) },
        })
      ).status,
      404,
    );
  } finally {
    await db.close();
    await rig.stop();
  }
});
