// Presses every button on the admin Post Versions pages (the list, each record's own page,
// the New and Edit forms, each Destroy) and checks each one does what the old site's does.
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

test("the admin Post Versions pages work like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  const idOf = async (n: string) =>
    (await db.sql<{ id: string }[]>`select id from posts_posts where number = ${n}`)[0]?.id ?? "";
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");
    const problem = await post(base, ada, "problem", "Too few benches");
    const problemId = await idOf(problem);

    // Two edits, so the problem has three versions.
    for (const words of ["Benches, take two.", "Benches, take three."])
      await send(base, ada, `/posts/${problem}/edit`, { title: "Too few benches", body: words });
    const versions = await db.sql<{ id: string }[]>`
      select id from versions_versions where post_id = ${problemId} order by at desc`;
    assert.equal(versions.length, 3);
    const [newest, middle, oldest] = versions.map((v) => v.id);

    // Not for everyone.
    for (const path of ["/admin/post_versions", `/admin/post_versions/${newest}`])
      assert.equal((await fetch(base + path, { headers: { cookie: cookie(bea) } })).status, 404);
    const adaId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ada'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, adaId ?? "", "admin"));

    // The old address opens the list here.
    let page = await open(base, ada, "/admin/post_versions");
    assert.match(page, /<h1>Post Versions<\/h1>/);
    assert.match(page, />Active</);
    assert.match(page, />Flags</);
    const ids = [...page.matchAll(/href="\/admin\/post_versions\/([0-9a-z]{26})"/g)].map(
      (m) => m[1] ?? "",
    );
    assert.ok(ids.includes(newest), "the newest version is listed");

    // One version's own page, as the old admin show page.
    page = await open(base, ada, `/admin/post_versions/${newest}`);
    assert.match(page, /Show PostVersion #/);
    assert.match(page, /Benches, take three\./);
    assert.match(page, />Too few benches</);
    assert.match(page, /href="\/admin\/post_versions\/[0-9a-z]{26}\/edit">Edit/);

    // The Edit form changes the version's words.
    page = await open(base, ada, `/admin/post_versions/${newest}/edit`);
    assert.match(page, /Edit PostVersion #/);
    let to = await send(base, ada, `/admin/post_versions/${newest}`, {
      active: "yes",
      content: "Benches, take four.",
      post: problemId,
      user: adaId ?? "",
    });
    assert.match(decodeURIComponent(to), /PostVersion was successfully updated\./);
    page = await open(base, ada, `/admin/post_versions/${newest}`);
    assert.match(page, /Benches, take four\./);

    // The New form makes a version.
    page = await open(base, ada, "/admin/post_versions/new");
    assert.match(page, /New Post Version/);
    to = await send(base, ada, "/admin/post_versions/new", {
      active: "yes",
      content: "A version made by an admin.",
      post: problemId,
      user: adaId ?? "",
    });
    assert.match(decodeURIComponent(to), /PostVersion was successfully created\./);
    const made = to.split("/").pop() ?? "";
    page = await open(base, ada, `/admin/post_versions/${made}`);
    assert.match(page, /A version made by an admin\./);

    // Destroy on a version removes it; the post then shows its newest version left.
    to = await send(base, ada, `/admin/post_versions/${made}/destroy`, {});
    assert.match(decodeURIComponent(to), /PostVersion was successfully destroyed\./);
    assert.equal(
      (await fetch(`${base}/admin/post_versions/${made}`, { headers: { cookie: cookie(ada) } }))
        .status,
      404,
    );

    // Destroying the last version left deletes the post, as the old site did.
    for (const v of [newest, middle, oldest])
      await send(base, ada, `/admin/post_versions/${v}/destroy`, {});
    assert.equal((await fetch(`${base}/posts/${problem}`)).status, 404);
    page = await open(base, ada, "/admin/post_versions");
    assert.doesNotMatch(page, /Benches, take/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
