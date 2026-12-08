// Opens the old needpedia.org address of every page the page list calls done, on a test copy,
// signed in as a master admin, and checks each one opens a page rather than Not Found.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { startRig } from "../tools/rig.ts";
import { readPages } from "../tools/rebuild.ts";
import { openDatabase } from "../src/core/db/offers.ts";
import { setLevel } from "../src/core/permissions/offers.ts";

test("every done page on the page list opens at its needpedia.org address", async () => {
  const pages = readPages(readFileSync("docs/rebuild/pages.md", "utf8"));
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const password = `Aa1!${randomBytes(18).toString("base64url")}`;
    const r = await fetch(base + "/accounts/sign-up", {
      method: "POST",
      redirect: "manual",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        name: "ada",
        email: "ada@example.org",
        password,
        password_confirmation: password,
      }).toString(),
    });
    const cookie = r.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    const [row] = await db.sql<{ person_id: string }[]>`
      select person_id from accounts_people where name = 'ada'
    `;
    assert.ok(await setLevel(db, row?.person_id ?? "", "master_admin"));
    const wrong: string[] = [];
    let opened = 0;
    for (const p of pages.filter((x) => x.status === "done" && !x.old.includes(":id"))) {
      const path = p.old.replace(/:tag/g, "water");
      const page = await fetch(base + path, { redirect: "manual", headers: { cookie } });
      const to = page.headers.get("location") ?? "";
      if (page.status === 404 || to.includes("sign-in"))
        wrong.push(`${path}: ${page.status} ${to}`);
      opened += 1;
    }
    assert.deepEqual(wrong, []);
    assert.ok(opened > 30, `opened ${opened} old addresses`);
  } finally {
    await db.close();
    await rig.stop();
  }
});
