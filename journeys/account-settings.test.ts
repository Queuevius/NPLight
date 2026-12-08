// Signs up with a full name and the old password rule, then changes name, email and password
// in Settings the way a person would.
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

test("Sign Up takes a full name, and Settings changes name, email and password", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  try {
    const signup = await open(base, { jar: new Map() }, "/accounts/sign-up");
    assert.ok(signup.includes('placeholder="Full Name"'), "Sign Up asks a Full Name");
    assert.ok(signup.includes("one special character from these"), "old password words");
    const weak = await fetch(base + "/accounts/sign-up", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        name: "Grace Hopper",
        email: "grace@example.org",
        password: "alllowercase",
        password_confirmation: "alllowercase",
      }).toString(),
    });
    assert.ok((await weak.text()).includes("Complexity requirement not met"), "weak refused");
    const password = `Aa1!${randomBytes(12).toString("base64url")}`;
    const grace: Person = { jar: new Map() };
    const to = await send(base, grace, "/accounts/sign-up", {
      name: "  Grace   Hopper ",
      email: "grace@example.org",
      password,
      password_confirmation: password,
    });
    assert.equal(to, "/posts", "signed up with a full name");
    const taken = await fetch(base + "/accounts/sign-up", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        name: "grace hopper",
        email: "other@example.org",
        password,
        password_confirmation: password,
      }).toString(),
    });
    assert.ok((await taken.text()).includes("That name is taken."), "same name refused");

    let settings = await open(base, grace, "/users/edit");
    assert.ok(settings.includes('value="Grace Hopper"'), "Settings shows the name");
    assert.ok(settings.includes('value="grace@example.org"'), "Settings shows the email");
    assert.ok(settings.includes("Save Changes</button>"), "Save Changes button");

    const newPassword = `Bb2_${randomBytes(12).toString("base64url")}`;
    let back = await send(base, grace, "/accounts/account", {
      name: "Rear Admiral Grace",
      email: "admiral@example.org",
      password: newPassword,
      password_confirmation: newPassword,
      current_password: "wrong",
    });
    settings = await open(base, grace, back);
    assert.ok(settings.includes("Current password is invalid"), "wrong password refused");
    assert.ok(settings.includes('value="Grace Hopper"'), "nothing changed on a wrong password");

    back = await send(base, grace, "/accounts/account", {
      name: "Rear Admiral Grace",
      email: "admiral@example.org",
      password: newPassword,
      password_confirmation: newPassword,
      current_password: password,
    });
    settings = await open(base, grace, back);
    assert.ok(settings.includes("verify your new email address"), "saved, new email to confirm");
    assert.ok(settings.includes('value="Rear Admiral Grace"'), "new name");
    assert.ok(settings.includes('value="grace@example.org"'), "old email kept until confirmed");

    // As on the old site: Password Changed to the old address, a confirm link to the new one.
    const sent = (await (await fetch(base + "/test-rig/emails")).json()) as {
      to: string;
      subject: string;
      text: string;
    }[];
    assert.ok(sent.some((m) => m.to === "grace@example.org" && m.subject === "Password Changed"));
    const confirm = sent.find((m) => m.to === "admiral@example.org");
    assert.equal(confirm?.subject, "Confirmation instructions");
    const link = /https?:\/\/\S+confirmation_token=\S+/.exec(confirm?.text ?? "")?.[0] ?? "";
    const opened = await fetch(link.replace(/^https?:\/\/[^/]+/, base), {
      redirect: "manual",
      headers: { cookie: cookie(grace) },
    });
    assert.match(opened.headers.get("location") ?? "", /successfully%20confirmed/);
    settings = await open(base, grace, "/users/edit");
    assert.ok(settings.includes('value="admiral@example.org"'), "new email once confirmed");

    const fresh: Person = { jar: new Map() };
    const old = await send(base, fresh, "/accounts/sign-in", {
      email: "admiral@example.org",
      password,
    });
    assert.notEqual(old, "/posts", "old password no longer works");
    const now = await send(base, fresh, "/accounts/sign-in", {
      email: "admiral@example.org",
      password: newPassword,
    });
    assert.equal(now, "/posts", "new email and password sign in");
  } finally {
    await rig.stop();
  }
});
