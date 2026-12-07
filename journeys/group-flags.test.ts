// Flags a group from the Group List, as on the old site, un-flags it, flags it again, and
// checks the admins see it on their Flags page and can clear it.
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

test("groups can be flagged from the Group List, and admins see the flags", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");
    const made = await send(base, ada, "/groups/new", {
      name: "River crew",
      about: "We clean the river.",
      join: "request",
    });
    const groupAt = made.split("?")[0] ?? "";
    assert.match(groupAt, /^\/groups\/[0-9a-z]{26}$/);
    const gid = groupAt.split("/").pop() ?? "";

    // Bea sees the flag button and its pop-up; nobody flags their own group.
    let list = await open(base, bea, "/groups");
    assert.ok(list.includes(`href="#flag-${gid}"`), "flag button");
    assert.ok(list.includes(`id="flag-${gid}"`), "flag pop-up");
    assert.ok(list.includes("Report this version"), "old pop-up title");
    assert.equal(
      await send(base, bea, `/groups/${gid}/flag`, { reason: "" }),
      "/groups?note=Reason%20can't%20be%20blank",
    );
    const to = await send(base, bea, `/groups/${gid}/flag`, { reason: "Spam group" });
    assert.equal(to, "/groups?note=Flag%20was%20successfully%20added.");
    list = await open(base, bea, to);
    assert.ok(list.includes("Un-Flag this group"), "flagged shows Un-Flag");
    assert.ok(!list.includes(`href="#flag-${gid}"`), "no second flag");
    assert.match(
      await send(base, ada, `/groups/${gid}/flag`, { reason: "mine" }),
      /can't%20flag%20your%20own/,
    );

    // Un-flag, then flag again.
    await send(base, bea, `/groups/${gid}/unflag`, {});
    list = await open(base, bea, "/groups");
    assert.ok(list.includes(`href="#flag-${gid}"`), "unflagged");
    await send(base, bea, `/groups/${gid}/flag`, { reason: "Really spam" });

    // Admins see it on Flags, with the group in the eye pop-up; Destroy clears the flag only.
    const adaId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ada'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, adaId ?? "", "admin"));
    let page = await open(base, ada, "/admin/flags");
    assert.ok(page.includes(">Really spam<"), "flag listed");
    assert.ok(page.includes("We clean the river."), "group shown in pop-up");
    const [flag] = await db.sql<{ id: string }[]>`select id from groups_flags`;
    page = await open(base, ada, `/admin/flags/${flag?.id ?? ""}`);
    assert.ok(page.includes(`href="/groups/${gid}">River crew</a>`), "flag page names the group");
    const done = await send(base, ada, `/admin/flags/${flag?.id ?? ""}/delete_flag`, {});
    assert.match(done, /^\/admin\/flags/);
    page = await open(base, ada, "/admin/flags");
    assert.ok(!page.includes(">Really spam<"), "flag gone");
    assert.ok((await open(base, bea, groupAt)).includes("River crew"), "group stays");
  } finally {
    await db.close();
    await rig.stop();
  }
});
