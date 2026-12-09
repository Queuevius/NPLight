// The old site's other sign-in pages: an account locks after five wrong passwords, Didn't
// receive unlock instructions and the emailed unlock link; Invite Friend's Send invitation and
// the emailed Set your password page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";
import { openDatabase } from "../src/core/db/offers.ts";

type Person = { jar: Map<string, string> };
type Sent = { to: string; subject: string; text: string };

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
  return { to: r.headers.get("location") ?? "", body: await r.text() };
}

async function open(base: string, p: Person, path: string) {
  const r = await fetch(base + path, { redirect: "manual", headers: { cookie: cookie(p) } });
  keep(p, r);
  return { to: r.headers.get("location") ?? "", body: await r.text() };
}

async function emails(base: string): Promise<Sent[]> {
  return (await (await fetch(base + "/test-rig/emails")).json()) as Sent[];
}

function linkIn(text: string): string {
  const m = /https?:\/\/\S+/.exec(text.split("\n").find((l) => /token=/.test(l)) ?? "");
  return new URL(m?.[0] ?? "http://x/").pathname + new URL(m?.[0] ?? "http://x/").search;
}

const pass = () => `Aa1!${randomBytes(12).toString("base64url")}`;

test("Accounts lock after five wrong passwords, and Invite Friend works as on the old site", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const password = pass();
    const ada: Person = { jar: new Map() };
    await send(base, ada, "/accounts/sign-up", {
      name: "ada",
      email: "ada@example.org",
      password,
      password_confirmation: password,
    });

    // Log in links to Didn't receive unlock instructions.
    const login = await open(base, { jar: new Map() }, "/accounts/sign-in");
    assert.ok(login.body.includes('href="/accounts/unlock/new"'), "unlock link on Log in");
    assert.ok(login.body.includes("receive unlock instructions?"), "its old words");

    // The page itself, at its old address.
    const nobody: Person = { jar: new Map() };
    const page = await open(base, nobody, "/users/unlock/new");
    assert.ok(page.body.includes("Resend unlock instructions</h2>"), "unlock page opens");
    const unknown = await send(base, nobody, "/accounts/unlock/new", { email: "zz@example.org" });
    assert.ok(unknown.body.includes("Email not found"), "unknown email");
    const open1 = await send(base, nobody, "/accounts/unlock/new", { email: "ada@example.org" });
    assert.ok(open1.body.includes("Email was not locked"), "not locked yet");

    // Five wrong passwords: a warning before the last, then locked, and an email.
    const said: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const r = await send(base, { jar: new Map() }, "/accounts/sign-in", {
        email: "ada@example.org",
        password: "wrong one",
      });
      said.push(r.body);
    }
    assert.ok(said[2]?.includes("do not match an account"), "a wrong password");
    assert.ok(said[3]?.includes("one more attempt before your account is locked"), "warning");
    assert.ok(said[4]?.includes("Your account is locked."), "locked");
    const right = await send(base, { jar: new Map() }, "/accounts/sign-in", {
      email: "ada@example.org",
      password,
    });
    assert.ok(right.body.includes("Your account is locked."), "the right password waits too");
    const first = (await emails(base)).filter((m) => m.subject === "Unlock instructions");
    assert.equal(first.length, 1, "the unlock email went out");
    assert.equal(first[0]?.to, "ada@example.org");
    assert.ok(first[0]?.text.includes("excessive number of unsuccessful sign in attempts"));

    // Resend gives a new link; the first stops working.
    const again = await send(base, nobody, "/accounts/unlock/new", { email: "ada@example.org" });
    assert.match(again.to, /^\/accounts\/sign-in\?note=/, "resent");
    const both = (await emails(base)).filter((m) => m.subject === "Unlock instructions");
    assert.equal(both.length, 2);
    const stale = await open(base, nobody, linkIn(first[0]?.text ?? ""));
    assert.ok(stale.body.includes("Unlock token is invalid"), "the older link is used up");
    const newest = linkIn(both[1]?.text ?? "").replace("/accounts/unlock", "/users/unlock");
    const opened = await open(base, nobody, newest);
    assert.match(opened.to, /^\/accounts\/sign-in\?note=Your%20account%20has%20been%20unlocked/);
    const back = await send(base, { jar: new Map() }, "/accounts/sign-in", {
      email: "ada@example.org",
      password,
    });
    assert.equal(back.to, "/posts", "signs in once unlocked");

    // Invite Friend: only for people whose switch is on.
    const bea: Person = { jar: new Map() };
    const beaPass = pass();
    await send(base, bea, "/accounts/sign-up", {
      name: "bea",
      email: "bea@example.org",
      password: beaPass,
      password_confirmation: beaPass,
    });
    const shut = await open(base, bea, "/users/invitation/new");
    assert.match(shut.to, /permission%20to%20invite%20friends/, "switch off: no page");
    const out = await open(base, { jar: new Map() }, "/users/invitation/new");
    assert.match(out.to, /^\/accounts\/sign-in\?note=/, "signed out: sign in first");
    const [row] = await db.sql<{ person_id: string }[]>`
      select person_id from auth_logins where email = 'bea@example.org'`;
    await db.sql`insert into accounts_features (person_id, feature)
      values (${row?.person_id ?? ""}, 'invitable')`;
    const wall = await open(base, bea, "/about");
    assert.ok(wall.body.includes('href="/users/invitation/new"'), "Invite Friend in the menu");
    const form = await open(base, bea, "/users/invitation/new");
    assert.ok(form.body.includes("Send invitation</h1>"), "Send invitation opens");
    assert.ok(form.body.includes("Send an invitation</button>"), "its button");
    const blank = await send(base, bea, "/accounts/invitation/new", { email: "" });
    assert.ok(blank.body.includes("Email can&#39;t be blank"), "blank refused");
    const taken = await send(base, bea, "/accounts/invitation/new", { email: "ada@example.org" });
    assert.ok(taken.body.includes("Email has already been taken"), "taken refused");
    const sent = await send(base, bea, "/accounts/invitation/new", { email: "cara@example.org" });
    assert.match(sent.to, /An%20invitation%20email%20has%20been%20sent%20to%20cara%40example.org/);
    const invite = (await emails(base)).find((m) => m.subject === "Invitation instructions");
    assert.equal(invite?.to, "cara@example.org");
    assert.ok(invite?.text.includes("Someone has invited you to"), "the old words");

    // Cara accepts from the email.
    const link = linkIn(invite?.text ?? "").replace("/accounts/invitation", "/users/invitation");
    const cara: Person = { jar: new Map() };
    const set = await open(base, cara, link);
    assert.ok(set.body.includes("Set your password</h1>"), "Set your password opens");
    assert.ok(set.body.includes('placeholder="Full Name"'), "Full Name box");
    const code = new URLSearchParams(link.split("?")[1] ?? "").get("invitation_token") ?? "";
    const caraPass = pass();
    const bad = await send(base, cara, "/accounts/invitation/accept", {
      invitation_token: code,
      name: "cara",
      password: caraPass,
      password_confirmation: "other",
    });
    assert.ok(bad.body.includes("doesn&#39;t match Password"), "confirmation must match");
    const done = await send(base, cara, "/accounts/invitation/accept", {
      invitation_token: code,
      name: "cara",
      password: caraPass,
      password_confirmation: caraPass,
    });
    assert.match(done.to, /Your%20password%20was%20set%20successfully/, "accepted");
    const home = await open(base, cara, "/accounts");
    assert.ok(home.body.includes("You are signed in as cara"), "signed in as Cara");
    const used = await open(base, { jar: new Map() }, link);
    assert.match(used.to, /invitation%20token%20provided%20is%20not%20valid/, "link used up");
  } finally {
    await db.close();
    await rig.stop();
  }
});
