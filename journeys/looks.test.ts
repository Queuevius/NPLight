// Looks per person (LNP35): Tony's 13 looks, the usual one and their own, picked in Settings
// (Your Look) or by asking Yvonne. Every page loads the person's look sheet after the site's.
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
  const r = await fetch(base + path, { headers: { cookie: cookie(p) }, redirect: "manual" });
  keep(p, r);
  const to = r.headers.get("location");
  if (to !== null) return open(base, p, to.replace("#end", ""));
  return r.text();
}

async function sheet(base: string, p: Person): Promise<string> {
  const r = await fetch(`${base}/notifications/look.css`, { headers: { cookie: cookie(p) } });
  assert.match(r.headers.get("content-type") ?? "", /text\/css/);
  return r.text();
}

test("a person picks a look, makes their own, and asks Yvonne for one", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  try {
    const visitor: Person = { jar: new Map() };
    assert.equal(await sheet(base, visitor), "", "a visitor gets the usual look");

    const ana: Person = { jar: new Map() };
    await send(base, ana, "/accounts/sign-up", {
      name: "ana",
      email: "ana@example.org",
      password: `Aa1!${randomBytes(18).toString("base64url")}`,
    });
    let page = await open(base, ana, "/users/edit");
    assert.match(page, /<h2>Your Look<\/h2>/);
    assert.match(page, /href="\/notifications\/look.css\?v=/, "every page loads the look sheet");
    assert.equal(
      (page.match(/name="look"/g) ?? []).length,
      15,
      "13 looks, the usual and their own",
    );
    assert.match(page, /<strong>Art Deco<\/strong> - deep green and gold/);
    assert.equal(await sheet(base, ana), "");

    // A named look: a dark one brings the dark settings first.
    let to = await send(base, ana, "/notifications/look", { look: "deco" });
    assert.match(to, /^\/users\/edit\?note=Your%20look%20is%20saved\.#look$/);
    let css = await sheet(base, ana);
    assert.match(css, /skin-dark\.css[^]*skin-deco\.css/);
    page = await open(base, ana, "/users/edit");
    assert.match(page, /value="deco" checked/);
    const deco = await fetch(`${base}/theme/skin-deco.css`);
    assert.match(await deco.text(), /--color-accent: #b8944a/);
    to = await send(base, ana, "/notifications/look", { look: "comic" });
    assert.doesNotMatch(await sheet(base, ana), /skin-dark/, "a light look has no dark settings");

    // Their own look: only checked colors, letters and corners get in.
    await send(base, ana, "/notifications/look", {
      look: "custom",
      page: "#101820",
      cards: "#1c2833",
      text: "#f0f0f0",
      accent: "red;}body{display:none",
      font: "serif",
      corners: "round",
    });
    css = await sheet(base, ana);
    assert.match(css, /skin-dark\.css/);
    assert.match(css, /--color-page: #101820;/);
    assert.match(css, /--color-accent: #007bff;/, "a bad color falls back");
    assert.match(css, /--font-body: Georgia/);
    assert.match(css, /--round-card: 20px;/);
    assert.doesNotMatch(css, /display:none/);
    await send(base, ana, "/notifications/look", { look: "usual" });
    assert.equal(await sheet(base, ana), "");

    // Yvonne changes it with a mark (the stand-in answers with the person's own words).
    to = await send(base, ana, "/assistants/send", {
      thread: "",
      body: "Make it [[look: Film Noir]]",
    });
    page = await open(base, ana, to.replace("#end", ""));
    assert.match(page, /\(Your look was changed\.\)/);
    assert.match(await sheet(base, ana), /skin-noir\.css/);
    await send(base, ana, "/assistants/send", {
      thread: "",
      body: "Now [[look: custom; page=#fff8e7; accent=#2e7d32; corners=square]]",
    });
    css = await sheet(base, ana);
    assert.match(css, /--color-page: #fff8e7;/);
    assert.match(css, /--round: 0;/);
    assert.doesNotMatch(css, /skin-dark/);
  } finally {
    await rig.stop();
  }
});
