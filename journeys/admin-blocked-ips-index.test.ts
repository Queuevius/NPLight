// Presses every button on the admin Blocked IPs list and its New form: adds an address, finds
// it in the list, opens it, and Unblocks it (the old list's Unblock, which asks first).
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

function noteOf(to: string): string {
  return decodeURIComponent(to.split("note=")[1] ?? "");
}

test("the admin Blocked IPs list and New form work like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");
    assert.equal(
      (await fetch(`${base}/admin/blocked_ips`, { headers: { cookie: cookie(bea) } })).status,
      404,
    );
    const adaId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ada'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, adaId ?? "", "admin"));

    // The list and its New blocked ip button.
    let page = await open(base, ada, "/admin/blocked_ips");
    assert.match(page, /<h1>Blocked Ips<\/h1>/);
    assert.match(page, /href="\/admin\/blocked_ips\/new"/);
    page = await open(base, ada, "/admin/blocked_ips/new");
    assert.match(page, /<h1>New Blocked Ip<\/h1>/);
    assert.match(page, /name="ip"/);

    // A blank address is refused; a real one is made and its page opens.
    let to = await send(base, ada, "/admin/blocked_ips", { ip: " " });
    assert.equal(to, "");
    to = await send(base, ada, "/admin/blocked_ips", { ip: "203.0.113.9" });
    assert.equal(noteOf(to), "Blocked ip was successfully created.");
    page = await open(base, ada, to.split("?")[0] ?? "");
    assert.match(page, /203.0.113.9/);

    // The list shows it with Id, Ip, Created at and Unblock; search and sort keep it.
    page = await open(base, ada, "/admin/blocked_ips");
    assert.match(page, />203.0.113.9</);
    assert.match(page, />Created at</);
    assert.match(page, />Unblock</);
    assert.match(page, /Are you sure you want to unblock this IP address/);
    page = await open(base, ada, "/admin/blocked_ips?search=203.0");
    assert.match(page, />203.0.113.9</);
    page = await open(base, ada, "/admin/blocked_ips?search=10.9");
    assert.doesNotMatch(page, />203.0.113.9</);
    page = await open(base, ada, "/admin/blocked_ips?order=ip&direction=desc");
    assert.match(page, />203.0.113.9</);

    // Unblock removes it, with the old notice.
    const id = (page.match(/action="\/admin\/blocked_ips\/([^"/]+)\/unblock"/) ?? [])[1] ?? "";
    assert.ok(id !== "", "the row has an Unblock");
    to = await send(base, ada, `/admin/blocked_ips/${id}/unblock`, {});
    assert.equal(noteOf(to), "IP 203.0.113.9 has been unblocked.");
    page = await open(base, ada, "/admin/blocked_ips");
    assert.doesNotMatch(page, />203.0.113.9</);
  } finally {
    await db.close();
    await rig.stop();
  }
});
