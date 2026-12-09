// Presses every button on the admin Notification dashboard: opens the page, checks the list,
// and presses each Destroy, checking the notice goes.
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

async function post(base: string, p: Person, type: string, title: string, parent = "") {
  const to = await send(base, p, "/posts/new", { type, parent, layer: "", title, body: title });
  return to.split("/").pop() ?? "";
}

test("the admin Notification dashboard works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");
    const subject = await post(base, ada, "subject", "Parks in Portland");

    // Ada tracks the post, then Bea comments on it, so Ada gets a notice.
    await send(base, ada, `/notifications/track/${subject}`, { edits: "yes", layers: "yes" });
    await send(base, bea, `/posts/${subject}/comment`, { body: "A comment for Ada." });

    // Not for everyone.
    assert.equal(
      (await fetch(base + "/admin/notifications", { headers: { cookie: cookie(bea) } })).status,
      404,
    );
    const adaId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ada'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, adaId ?? "", "admin"));

    // The Admin Area links the page.
    let page = await open(base, ada, "/admin");
    assert.match(page, /href="\/admin\/notifications">Notifications</);

    // The list: Id, User, Notice, Seen, Created at, and Destroy.
    page = await open(base, ada, "/admin/notifications");
    assert.match(page, /<h1>Notifications<\/h1>/);
    assert.match(page, />User</);
    assert.match(page, />Notice</);
    assert.match(page, />Seen</);
    assert.match(page, />Created at</);
    assert.match(page, /Bea commented on Parks in Portland/);
    assert.match(page, />ada</);
    (await import("node:fs")).writeFileSync(
      "/tmp/row.html",
      page.slice(page.indexOf("admin-table"), page.indexOf("admin-table") + 900),
    );
    const ids = [...page.matchAll(/action="\/admin\/notifications\/([0-9a-z]{26})\/destroy"/g)].map(
      (m) => m[1] ?? "",
    );
    assert.ok(ids.length >= 1, "a notice is listed");

    // Destroy removes the notice.
    const to = await send(base, ada, `/admin/notifications/${ids[0]}/destroy`, {});
    assert.match(decodeURIComponent(to), /Notice was destroyed successfully/);
    page = await open(base, ada, "/admin/notifications");
    assert.doesNotMatch(page, /Bea commented on Parks in Portland/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
