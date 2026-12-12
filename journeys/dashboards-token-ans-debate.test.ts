// Presses every button on the admin Token Ans Debates page (answers and arguments under
// question and debate tokens): opens it, makes one, opens its page, edits it, and Destroys
// it, checking each step.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";
import { openDatabase } from "../src/core/db/offers.ts";
import { setLevel } from "../src/core/permissions/offers.ts";
import { newId } from "../src/core/ids/offers.ts";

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

function noteOf(to: string): string {
  return decodeURIComponent(to.split("note=")[1] ?? "");
}

test("the admin Token Ans Debates page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ann = await join(base, "ann");
    const ben = await join(base, "ben");

    // Not for everyone.
    assert.equal(
      (await fetch(`${base}/admin/token_ans_debates`, { headers: { cookie: cookie(ben) } })).status,
      404,
    );
    const ids = await db.sql<
      { name: string; person_id: string }[]
    >`select name, person_id from accounts_people where name in ('ann', 'ben')`;
    const annId = ids.find((r) => r.name === "ann")?.person_id ?? "";
    const benId = ids.find((r) => r.name === "ben")?.person_id ?? "";
    assert.ok(await setLevel(db, annId, "admin"));
    const tokenId = newId();
    await db.sql`
      insert into tokens_tokens (id, post_id, person_id, kind, body)
      values (${tokenId}, ${newId()}, ${benId}, 'debate', 'Is land free?')
    `;

    // The list opens with the New token ans debate button.
    let page = await open(base, ann, "/admin/token_ans_debates");
    assert.match(page, /<h1>Token Ans Debates<\/h1>/);
    assert.match(page, />New token ans debate</);

    // The New form makes one; a missing debate type is refused.
    page = await open(base, ann, "/admin/token_ans_debates/new");
    assert.match(page, />Debate type</);
    const form = { content: "Yes, it should be.", user: benId, post_token: tokenId };
    page = await (
      await fetch(`${base}/admin/token_ans_debates/new`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", cookie: cookie(ann) },
        body: new URLSearchParams({ ...form, debate_type: "" }).toString(),
      })
    ).text();
    assert.match(page, /Debate type is not included in the list/);
    let to = await send(base, ann, "/admin/token_ans_debates/new", { ...form, debate_type: "for" });
    assert.equal(noteOf(to), "TokenAnsDebate was successfully created.");

    // The list shows it, and its page opens.
    page = await open(base, ann, "/admin/token_ans_debates");
    assert.match(page, /Yes, it should be\./);
    const rowId = (page.match(/href="\/admin\/token_ans_debates\/([0-9a-z]{26})"/) ?? [])[1] ?? "";
    assert.ok(rowId !== "", "the row has a page");
    page = await open(base, ann, `/admin/token_ans_debates/${rowId}`);
    assert.match(page, /<h1>Show /);
    assert.match(page, />for</);

    // The Edit form changes it.
    page = await open(base, ann, `/admin/token_ans_debates/${rowId}/edit`);
    assert.match(page, />Update TokenAnsDebate</);
    to = await send(base, ann, `/admin/token_ans_debates/${rowId}`, {
      ...form,
      content: "Only some of it.",
      debate_type: "for",
    });
    assert.equal(noteOf(to), "TokenAnsDebate was successfully updated.");
    page = await open(base, ann, `/admin/token_ans_debates/${rowId}`);
    assert.match(page, /Only some of it\./);

    // The old address opens the list here.
    const old = await fetch(`${base}/admin/token_ans_debates`, {
      headers: { cookie: cookie(ann), "x-np-old-address": "/admin/token_ans_debates" },
    });
    assert.equal(old.status, 200);
    assert.match(await old.text(), /<h1>Token Ans Debates<\/h1>/);

    // Destroy removes it.
    to = await send(base, ann, `/admin/token_ans_debates/${rowId}/destroy`, {});
    assert.equal(noteOf(to), "TokenAnsDebate was successfully destroyed.");
    page = await open(base, ann, "/admin/token_ans_debates");
    assert.doesNotMatch(page, /Only some of it\./);
  } finally {
    await db.close();
    await rig.stop();
  }
});
