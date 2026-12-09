// Opens the admin Answers page and presses every button and sends every form on it (Bulk
// Delete, Delete All Answers), checking the page after each step, as the old site's did.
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

test("the admin Answers page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    // The admins' question, and two people answering it.
    await db.sql`insert into survey_questions (id, body) values ('q0000000000000000000000001', 'How easy is posting?')`;
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");
    await send(base, ada, "/survey", {
      q0: "q0000000000000000000000001",
      pick0: "",
      comment0: "Ada says it is easy",
      back: "/posts",
    });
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

    // The old address opens this page.
    let page = await open(base, ada, "/admin/answers");
    assert.match(page, /<h1>Answers<\/h1>/);
    assert.match(page, />Id</);
    assert.match(page, />User</);
    assert.match(page, />Body</);
    assert.match(page, /Delete All Answers/);
    assert.match(page, /New answer/);
    assert.match(page, /Bulk Delete/);
    assert.match(page, /select-all-checkbox/);
    assert.match(page, /Ada says it is easy/);
    assert.match(page, /Bea says it is hard/);
    const ids = [...page.matchAll(/name="answers_ids\[\]" value="([0-9a-z]{26})"/g)].map(
      (m) => m[1] ?? "",
    );
    assert.equal(ids.length, 2, "one checkbox per answer");

    // Bulk Delete removes only the chosen answer.
    let to = await send(base, ada, "/admin/answers/bulk_delete", { "answers_ids[]": ids[0] ?? "" });
    assert.match(decodeURIComponent(to), /Selected answers have been deleted successfully/);
    page = await open(base, ada, "/admin/answers");
    assert.doesNotMatch(page, /Ada says it is easy/);
    assert.match(page, /Bea says it is hard/);

    // Delete All Answers removes the rest.
    to = await send(base, ada, "/admin/answers/all_delete", {});
    assert.match(decodeURIComponent(to), /All answers have been deleted successfully/);
    page = await open(base, ada, "/admin/answers");
    assert.doesNotMatch(page, /Bea says it is hard/);
    assert.equal(
      (await db.sql<{ n: number }[]>`select count(*)::int as n from survey_answers`)[0]?.n,
      0,
    );
  } finally {
    await db.close();
    await rig.stop();
  }
});
