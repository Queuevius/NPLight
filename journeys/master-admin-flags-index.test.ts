// The master admin Flags page (old master_admin/flags): opens it, presses every button (the
// eye pop-ups, each Destroy, each flag's own page) and checks each one does what the old
// site's does. The old address /master_admin/flags opens it here.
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

function entryIds(page: string): string[] {
  return [...page.matchAll(/id="entry-([0-9a-z]{26})"/g)].map((m) => m[1] ?? "");
}

test("the master admin Flags page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  const idOf = async (n: string) =>
    (await db.sql<{ id: string }[]>`select id from posts_posts where number = ${n}`)[0]?.id ?? "";
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");
    const subject = await post(base, ada, "subject", "Parks in Portland");
    const problem = await post(base, ada, "problem", "Too few benches", subject);
    const other = await post(base, ada, "subject", "Bike lanes");
    const problemId = await idOf(problem);
    const otherId = await idOf(other);

    // Two edits, so the problem has three versions; a comment.
    for (const words of ["Benches, take two.", "Benches, take three."])
      await send(base, ada, `/posts/${problem}/edit`, { title: "Too few benches", body: words });
    await send(base, bea, `/posts/${problem}/comment`, { body: "Bea says this is rude." });
    let page = await open(base, ada, `/posts/${problem}`);
    const [comment] = entryIds(page);
    assert.ok(comment !== undefined, "comment shown");
    const versions = await db.sql<{ id: string }[]>`
      select id from versions_versions where post_id = ${problemId} order by at desc`;
    assert.equal(versions.length, 3);
    const [, middle] = versions.map((v) => v.id);

    // Bea flags the other post, the comment and the middle version.
    await send(base, bea, `/reactions/${otherId}/flag`, { reason: "Off topic post" });
    await send(base, bea, `/reactions/${problemId}/item/comment/${comment}`, {
      reason: "Rude comment",
    });
    await send(base, bea, `/reactions/${problemId}/item/version/${middle}`, {
      reason: "Bad version",
    });

    // Not for everyone: a plain person and an admin both get nothing.
    for (const path of ["/master_admin/flags", "/admin/master-flags"])
      assert.equal((await fetch(base + path, { headers: { cookie: cookie(bea) } })).status, 404);
    const adaId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ada'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, adaId ?? "", "admin"));
    assert.equal(
      (await fetch(base + "/admin/master-flags", { headers: { cookie: cookie(ada) } })).status,
      404,
      "an admin cannot open the master admin page",
    );
    assert.ok(await setLevel(db, adaId ?? "", "master_admin"));

    // The old address opens the page here.
    page = await open(base, ada, "/master_admin/flags");
    assert.match(page, /<h1>Flags<\/h1>/);
    assert.match(page, />Pereview</);

    // The Master Admin Area links it.
    page = await open(base, ada, "/master_admin");
    assert.match(page, /href="\/master_admin\/flags">Flags</);

    // Flags: newest first, with Id, Reason, User, the eye pop-up and Destroy.
    page = await open(base, ada, "/admin/master-flags");
    assert.match(page, /<h1>Flags<\/h1>/);
    assert.match(page, />Pereview</);
    const reasons = [...page.matchAll(/>(Off topic post|Rude comment|Bad version)</g)].map(
      (m) => m[1],
    );
    assert.deepEqual(reasons, ["Bad version", "Rude comment", "Off topic post"]);
    assert.match(page, /Bea says this is rude\./, "the comment shows in its pop-up");
    assert.match(page, /Benches, take two\./, "the version shows in its pop-up");
    const flagIds = [...page.matchAll(/href="\/master_admin\/flags\/([0-9a-z]{26})"/g)].map(
      (m) => m[1] ?? "",
    );
    const [versionFlag, commentFlag, postFlag] = [...new Set(flagIds)];

    // One flag's own page, through the old address.
    page = await open(base, ada, `/master_admin/flags/${postFlag}`);
    assert.match(page, /Show Flag #/);
    assert.match(page, />Bike lanes</);
    assert.match(page, /Off topic post/);
    page = await open(base, ada, `/master_admin/flags/${commentFlag}`);
    assert.match(page, />Comment #/);

    // Destroy on the comment's flag deletes the comment; its flag goes with it.
    let to = await send(base, ada, `/admin/master-flags/${commentFlag}/delete_flag`, {});
    assert.match(decodeURIComponent(to), /Comment was destroyed successfully/);
    page = await open(base, ada, `/posts/${problem}`);
    assert.doesNotMatch(page, /Bea says this is rude/);
    page = await open(base, ada, "/master_admin/flags");
    assert.doesNotMatch(page, /Rude comment/);

    // Destroy on the version's flag removes the middle version from the history.
    to = await send(base, ada, `/admin/master-flags/${versionFlag}/delete_flag`, {});
    assert.match(decodeURIComponent(to), /PostVersion was destroyed successfully/);
    assert.equal(
      (await fetch(`${base}/versions/${middle}`, { headers: { cookie: cookie(ada) } })).status,
      404,
    );

    // Destroy on the post's flag destroys the post for good.
    to = await send(base, ada, `/admin/master-flags/${postFlag}/delete_flag`, {});
    assert.match(decodeURIComponent(to), /Post was destroyed successfully/);
    assert.equal((await fetch(`${base}/posts/${other}`)).status, 404);
    page = await open(base, ada, "/master_admin/flags");
    assert.doesNotMatch(page, /Off topic post|Bad version/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
