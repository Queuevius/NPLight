// Opens the AI helper the way people would on the old site: the butler button in the top bar
// with its small helper, and the full page (See All), each opened with the person's token.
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

async function join(base: string, name: string): Promise<Person> {
  const p: Person = { jar: new Map() };
  await send(base, p, "/accounts/sign-up", {
    name,
    email: `${name}@example.org`,
    password: randomBytes(18).toString("base64url"),
  });
  return p;
}

const GREETER = "https://needpedia-greeter-production.vercel.app/";

function frames(page: string): string[] {
  return [...page.matchAll(/<iframe[^>]*src="([^"]+)"/g)].map((m) =>
    (m[1] ?? "").replaceAll("&amp;", "&"),
  );
}

test("the AI helper works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  try {
    // A visitor: the butler button and the full page use one token kept in their browser.
    const visitor: Person = { jar: new Map() };
    let page = await open(base, visitor, "/posts");
    assert.match(page, /title="AI helper"/, "the butler button is in the bar");
    assert.doesNotMatch(page, /See All/, "visitors get no See All link");
    let r = await fetch(`${base}/assistants`, { headers: { cookie: cookie(visitor) } });
    keep(visitor, r);
    page = await r.text();
    const kept = visitor.jar.get("np_visitor") ?? "";
    assert.match(kept, /^[0-9a-z]{26}$/, "the visitor gets a lasting token");
    const full = frames(page).find((f) => !f.includes("sidebar")) ?? "";
    assert.equal(full, `${GREETER}?user_token=${kept}`);
    r = await fetch(`${base}/assistants`, { headers: { cookie: cookie(visitor) } });
    assert.ok(frames(await r.text()).some((f) => f.includes(`user_token=${kept}&sidebar=false`)));

    // Signed in: the person's own token, See All, and the first-time greeting.
    const ann = await join(base, "ann");
    page = await open(base, ann, "/posts");
    assert.match(page, /href="\/assistants"[^>]*>\s*See All/);
    const small = frames(page)[0] ?? "";
    assert.match(small, /\?user_token=[0-9a-z]{26}&sidebar=false&firsttime=true$/);
    page = await open(base, ann, "/assistants");
    const token = (small.match(/user_token=([0-9a-z]{26})/) ?? [])[1] ?? "";
    assert.ok(frames(page).includes(`${GREETER}?user_token=${token}&firsttime=true`));
  } finally {
    await rig.stop();
  }
});
