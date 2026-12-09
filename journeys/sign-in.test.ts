// Opens Log in and Sign Up the way a person would, and checks they work like the old site's.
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

async function open(base: string, p: Person, path: string): Promise<string> {
  const r = await fetch(base + path, { headers: { cookie: cookie(p) } });
  return r.text();
}

test("Log in and Sign Up work like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  try {
    const login = await open(base, { jar: new Map() }, "/accounts/sign-in");
    for (const want of [
      "Log in</h1>",
      'placeholder="Email Address"',
      'placeholder="Password"',
      "OR",
    ])
      assert.ok(login.includes(want), `Log in shows ${want}`);
    assert.ok(login.includes('class="password-show"'), "the password box has a Show button");
    assert.ok(login.includes('href="/accounts/sign-up">Sign up</a>'), "Sign up link");
    const signup = await open(base, { jar: new Map() }, "/accounts/sign-up");
    for (const want of ["Sign Up</h1>", 'placeholder="Confirm Password"', "Sign up</button>"])
      assert.ok(signup.includes(want), `Sign Up shows ${want}`);
    const password = `Aa1!${randomBytes(18).toString("base64url")}`;
    const ada: Person = { jar: new Map() };
    const r = await fetch(base + "/accounts/sign-up", {
      method: "POST",
      redirect: "manual",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        name: "ada",
        email: "ada@example.org",
        password,
        password_confirmation: "something else",
      }).toString(),
    });
    assert.ok(
      (await r.text()).includes("doesn&#39;t match Password"),
      "mismatched confirmation refused",
    );
    await send(base, ada, "/accounts/sign-up", {
      name: "ada",
      email: "ada@example.org",
      password,
      password_confirmation: password,
    });
    const bea: Person = { jar: new Map() };
    const to = await send(base, bea, "/accounts/sign-in", { email: "ada@example.org", password });
    assert.equal(to, "/posts", "Log in works");
    // Someone copied from needpedia.org signs in with the password they used there.
    const db = openDatabase(rig.a.databaseUrl);
    const oldHash = "$2a$04$omjG/Ajy2N4yoBHzSsrLDOo" + "chmmNONkDhvX/cavMJhawid3TUZOES";
    await db.sql`update auth_logins set password_hash = ${oldHash} where email = 'ada@example.org'`;
    const wrong = await send(base, { jar: new Map() }, "/accounts/sign-in", {
      email: "ada@example.org",
      password: "not it",
    });
    assert.notEqual(wrong, "/posts", "a wrong old password is refused");
    const cleo: Person = { jar: new Map() };
    const old = await send(base, cleo, "/accounts/sign-in", {
      email: "ada@example.org",
      password: "old site pass 7",
    });
    assert.equal(old, "/posts", "the old site's password works");
    const [row] = await db.sql<{ password_hash: string }[]>`
      select password_hash from auth_logins where email = 'ada@example.org'`;
    assert.ok(!(row?.password_hash ?? "").startsWith("$2"), "kept this site's way after sign-in");
    const again = await send(base, { jar: new Map() }, "/accounts/sign-in", {
      email: "ada@example.org",
      password: "old site pass 7",
    });
    assert.equal(again, "/posts", "the same password still works afterwards");
    await db.close();
  } finally {
    await rig.stop();
  }
});
