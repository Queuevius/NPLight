// Opens Log in and Sign Up the way a person would, and checks they work like the old site's.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";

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
  } finally {
    await rig.stop();
  }
});
