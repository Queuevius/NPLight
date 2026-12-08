// The one-time check before a first Have, Want or Time Bank post (the owner's choice, not on the
// old site): it pops up on those forms, emails a code, and once the code is typed in the
// person is never asked again. Other kinds of post never ask.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";
import { openDatabase } from "../src/core/db/offers.ts";

type Person = { jar: Map<string, string> };
type Sent = { to: string; subject: string; text: string };

const cookie = (p: Person): string => [...p.jar].map(([k, v]) => `${k}=${v}`).join("; ");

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

const open = async (base: string, p: Person, path: string): Promise<string> =>
  (await fetch(base + path, { headers: { cookie: cookie(p) } })).text();

async function join(base: string, name: string): Promise<Person> {
  const p: Person = { jar: new Map() };
  const password = `Aa1!${randomBytes(18).toString("base64url")}`;
  await send(base, p, "/accounts/sign-up", {
    name,
    email: `${name}@example.org`,
    password,
    password_confirmation: password,
  });
  return p;
}

test("Have, Want and Time Bank posts ask for a one-time emailed code", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    // Other posts never ask.
    let page = await open(base, ada, "/posts/new?type=subject");
    assert.doesNotMatch(page, /One quick check/);

    // The Have form pops it up, with the reason, the email, and a way out.
    page = await open(base, ada, "/posts/new?type=have");
    assert.match(page, /One quick check/);
    assert.match(page, /anything illegal/);
    assert.match(page, /ada@example\.org/);
    assert.match(page, /href="\/posts\/have"[^>]*>Not now/);
    page = await open(base, ada, "/posts/new?type=want");
    assert.match(page, /href="\/posts\/want"[^>]*>Not now/);
    page = await open(base, ada, "/bartering/gigs/new");
    assert.match(page, /One quick check/);

    // Saving a Have post first goes back to the form, and nothing is saved.
    let to = await send(base, ada, "/posts/new", { type: "have", title: "Bike", body: "Spare" });
    assert.equal(to, "/posts/new?type=have");
    to = await send(base, ada, "/bartering/gigs", { title: "Help", body: "x", amount: "1" });
    assert.equal(to, "/bartering/gigs/new");
    const none = await db.sql`select 1 from posts_posts where title = 'Bike'`;
    assert.equal(none.length, 0);

    // Email me the code: a six-digit code arrives.
    to = await send(base, ada, "/accounts/check/send", { back: "/posts/new?type=have" });
    assert.match(to, /^\/accounts\/check\?back=/);
    page = await open(base, ada, to);
    assert.match(page, /We sent you a code/);
    const sent = (await (await fetch(base + "/test-rig/emails")).json()) as Sent[];
    const mail = sent.find(
      (m) => m.to === "ada@example.org" && m.subject === "Your Needpedia code",
    );
    const code = /code is (\d{6})/.exec(mail?.text ?? "")?.[1] ?? "";
    assert.match(code, /^\d{6}$/);

    // Asking again at once waits a minute; a wrong code is refused.
    to = await send(base, ada, "/accounts/check/send", { back: "/posts/new?type=have" });
    assert.equal(to, "");
    const wrong = code === "000000" ? "111111" : "000000";
    const r = await fetch(base + "/accounts/check", {
      method: "POST",
      redirect: "manual",
      headers: { "content-type": "application/x-www-form-urlencoded", cookie: cookie(ada) },
      body: new URLSearchParams({ back: "/posts/new?type=have", code: wrong }).toString(),
    });
    assert.match(await r.text(), /That code is not right/);

    // The right code: back to the form, thanked, never asked again.
    to = await send(base, ada, "/accounts/check", { back: "/posts/new?type=have", code });
    assert.equal(to, "/posts/new?type=have&checked=1");
    page = await open(base, ada, to);
    assert.match(page, /your account is verified/);
    assert.doesNotMatch(page, /checkModal/);
    page = await open(base, ada, "/bartering/gigs/new");
    assert.doesNotMatch(page, /checkModal/);
    to = await send(base, ada, "/posts/new", { type: "have", title: "Bike", body: "Spare" });
    assert.notEqual(to, "/posts/new?type=have");
    const made = await db.sql`select 1 from posts_posts where title = 'Bike'`;
    assert.equal(made.length, 1);

    // Someone else is still asked; a back address elsewhere goes to the posts page.
    const ben = await join(base, "ben");
    page = await open(base, ben, "/posts/new?type=want");
    assert.match(page, /checkModal/);
    page = await open(base, ben, "/accounts/check?back=/somewhere/else");
    assert.match(page, /name="back" value="\/posts"/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
