// Fills in the User Survey the way a person would and checks it works like the old site's
// feedback form: each question with its answers and a comment box, then Save.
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

test("the User Survey works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    // The admins' questions (the old site's master admin writes these).
    await db.sql`insert into survey_questions (id, body) values ('q0000000000000000000000001', 'How easy is posting?')`;
    await db.sql`insert into survey_options (id, question_id, body) values
      ('p0000000000000000000000001', 'q0000000000000000000000001', 'Easy'),
      ('p0000000000000000000000002', 'q0000000000000000000000001', 'Hard')`;
    const visitor = await fetch(`${base}/survey`, { redirect: "manual" });
    assert.match(
      visitor.headers.get("location") ?? "",
      /^\/accounts\/sign-in(\?|$)/,
      "signed-in people only",
    );
    const ada = await join(base, "ada");
    const page = await open(base, ada, "/survey");
    assert.ok(page.includes("User Survey"), "heading");
    assert.ok(page.includes("<h3>How easy is posting?</h3>"), "question");
    assert.ok(page.includes(">Easy</label>") && page.includes(">Hard</label>"), "answers to pick");
    assert.ok(page.includes('placeholder="Comment"'), "comment box");
    const to = await send(base, ada, "/survey", {
      q0: "q0000000000000000000000001",
      pick0: "p0000000000000000000000002",
      comment0: "The editor is slow on my phone",
      back: "/posts",
    });
    assert.equal(to, "/posts?note=Thanks%20for%20your%20feedback.");
    const saved = await db.sql<
      { option_id: string; comment: string }[]
    >`select option_id, comment from survey_answers`;
    assert.equal(saved.length, 1);
    assert.equal(saved[0]?.option_id, "p0000000000000000000000002");
    assert.equal(saved[0]?.comment, "The editor is slow on my phone");
  } finally {
    await db.close();
    await rig.stop();
  }
});
