// Uses profile pictures the way people would and checks they work like the old site's: the
// man in a suit on a Wall with no picture, the grey head elsewhere, the camera button only on
// your own Wall, Update Profile Image with Submit, the notice after, and the new picture shown
// on the Wall, the friends pages and in conversations. Files that are not pictures are refused.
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

async function upload(base: string, p: Person, bytes: Uint8Array<ArrayBuffer>, type: string) {
  const form = new FormData();
  form.append("profile_image", new Blob([bytes], { type }), "me.png");
  const r = await fetch(base + "/accounts/picture", {
    method: "POST",
    redirect: "manual",
    headers: { cookie: cookie(p) },
    body: form,
  });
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

// What the site checks a PNG picture by: its first bytes. The rest stands in for a picture.
const DOT: Uint8Array<ArrayBuffer> = new Uint8Array([
  0x89,
  0x50,
  0x4e,
  0x47,
  0x0d,
  0x0a,
  0x1a,
  0x0a,
  ...Buffer.from("a stand-in picture"),
]);

test("profile pictures work like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const ben = await join(base, "ben");
    const idOf = async (name: string) => {
      const [row] = await db.sql<{ person_id: string }[]>`
        select person_id from accounts_people where name = ${name}
      `;
      return row?.person_id ?? "";
    };
    const adaId = await idOf("ada");
    const benId = await idOf("ben");

    // No picture yet: the man in a suit on the Wall, the grey head elsewhere.
    let r = await fetch(`${base}/accounts/picture/${adaId}?wall=1`);
    assert.equal(r.headers.get("content-type"), "image/svg+xml");
    assert.match(await r.text(), /#a458a2/);
    r = await fetch(`${base}/accounts/picture/${adaId}`);
    assert.match(await r.text(), /#c5c5c5/);

    // Ada's own Wall: her picture, the camera button and the Update Profile Image box.
    let page = await open(base, ada, "/posts/wall");
    assert.ok(page.includes(`/accounts/picture/${adaId}?wall=1`));
    assert.match(page, /href="#update-profile-image"/);
    assert.match(page, /Update Profile Image/);
    assert.match(page, /name="profile_image"/);

    // Ben sees Ada's picture on her Wall, but no camera button.
    page = await open(base, ben, `/posts/wall?uuid=${adaId}`);
    assert.ok(page.includes(`/accounts/picture/${adaId}?wall=1`));
    assert.doesNotMatch(page, /href="#update-profile-image"/);

    // Something that is not a picture is refused, and nothing changes.
    let to = await upload(base, ada, new TextEncoder().encode("not a picture"), "image/png");
    assert.match(decodeURIComponent(to), /JPEG or PNG/);
    r = await fetch(`${base}/accounts/picture/${adaId}`);
    assert.equal(r.headers.get("content-type"), "image/svg+xml");
    await r.text();

    // Submit a picture: back to the Wall with the old notice, and the picture is hers now.
    to = await upload(base, ada, DOT, "image/png");
    assert.match(to, /^\/wall\?note=/);
    page = await open(base, ada, to);
    assert.match(page, /Your profile image has been changed/);
    r = await fetch(`${base}/accounts/picture/${adaId}?wall=1`);
    assert.equal(r.headers.get("content-type"), "image/png");
    assert.deepEqual(new Uint8Array(await r.arrayBuffer()), new Uint8Array(DOT));
    const tag = r.headers.get("etag") ?? "";
    r = await fetch(`${base}/accounts/picture/${adaId}`, { headers: { "if-none-match": tag } });
    assert.equal(r.status, 304);

    // A second picture takes the first one's place.
    await upload(base, ada, DOT, "image/png");
    const kept = await db.sql`select 1 from accounts_pictures where person_id = ${adaId}`;
    assert.equal(kept.length, 1);

    // Signed out, nothing is kept.
    const nobody: Person = { jar: new Map() };
    assert.match(
      (await upload(base, nobody, DOT, "image/png")) ?? "",
      /^\/accounts\/sign-in(\?|$)/,
    );

    // Her picture on the friend pages and in a conversation with Ben.
    await send(base, ben, "/messages/add", { to: adaId, message: "hi" });
    page = await open(base, ada, "/messages/requests");
    assert.ok(page.includes(`/accounts/picture/${benId}`));
    await send(base, ben, "/messages/start", { to: adaId });
    page = await open(base, ben, "/messages");
    assert.ok(page.includes(`/accounts/picture/${adaId}`));
  } finally {
    await db.close();
    await rig.stop();
  }
});
