// FAQs: a master admin writes, changes and removes questions on the old admin list, and anyone
// the AI helper beside them; the AI helper also makes a tour for someone who asks.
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

test("master admins keep the FAQs, and anyone reads them", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");
    const visitor: Person = { jar: new Map() };
    const adaId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ada'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, adaId ?? "", "master_admin"));

    // Only master admins see the list.
    assert.ok((await open(base, ada, "/master_admin")).includes('href="/master_admin/faqs">FAQs<'));
    assert.equal(
      (await fetch(`${base}/master_admin/faqs`, { headers: { cookie: cookie(bea) } })).status,
      404,
    );
    assert.match(await open(base, ada, "/master_admin/faqs/new"), /New Faq/);

    // Blank is refused; then two questions go in.
    let to = await send(base, ada, "/site-pages/admin", { question: "", body: "" });
    assert.match(decodeURIComponent(to), /can't be blank/);
    to = await send(base, ada, "/site-pages/admin", {
      question: "What is Needpedia?",
      body: "<p>An archive of <b>ideas</b> for problems.</p>",
    });
    assert.match(decodeURIComponent(to), /successfully created/);
    await send(base, ada, "/site-pages/admin", {
      question: "Who can post?",
      body: "<p>Anyone with an account.</p>",
    });
    let list = await open(base, ada, "/master_admin/faqs");
    assert.match(list, /What is Needpedia\?/);
    assert.match(list, /An archive of ideas for problems\./);

    // Anyone reads them, oldest first, the first one open.
    let page = await open(base, visitor, "/faq");
    assert.match(page, /<b>FAQs<\/b>/);
    assert.match(
      page,
      /<details class="faq" open[^>]*><summary><strong>Question:<\/strong> What is Needpedia\?/,
    );
    assert.match(page, /<b>ideas<\/b>/);
    assert.ok(page.indexOf("What is Needpedia?") < page.indexOf("Who can post?"));

    // The same pages at this copy's own addresses.
    assert.match(await open(base, visitor, "/site-pages/faq"), /Who can post\?/);
    assert.match(await open(base, ada, "/site-pages/admin"), /Who can post\?/);

    // Edit one, then remove it.
    const id = /href="\/site-pages\/admin\/([0-9a-z]{26})\/edit"/.exec(list)?.[1] ?? "";
    assert.match(await open(base, ada, `/master_admin/faqs/${id}/edit`), /Edit Faq/);
    to = await send(base, ada, `/site-pages/admin/${id}`, {
      question: "What is Needpedia, really?",
      body: "<p>A wiki of needs.</p>",
    });
    assert.match(decodeURIComponent(to), /successfully updated/);
    page = await open(base, visitor, "/faq");
    assert.match(page, /What is Needpedia, really\?/);
    assert.match(page, /A wiki of needs\./);
    await send(base, bea, `/site-pages/admin/${id}/destroy`, {});
    assert.match(await open(base, visitor, "/faq"), /really/);
    await send(base, ada, `/site-pages/admin/${id}/destroy`, {});
    page = await open(base, visitor, "/faq");
    assert.doesNotMatch(page, /really/);
    assert.match(page, /Who can post\?/);
    list = await open(base, ada, "/master_admin/faqs");
    assert.doesNotMatch(list, /really/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
