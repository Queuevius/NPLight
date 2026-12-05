// Presses every button in the Layers menu the way a person would, and checks it works like the
// old site's: Default Layer, Add Layer, then each layer by its title.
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

async function post(base: string, p: Person, type: string, title: string, parent = "") {
  const to = await send(base, p, "/posts/new", { type, parent, layer: "", title, body: title });
  return to.split("/").pop() ?? "";
}

test("the Layers menu works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  try {
    const ada = await join(base, "ada");
    const subject = await post(base, ada, "subject", "Clean rivers in Portland");
    let page = await open(base, ada, `/posts/${subject}`);
    assert.ok(
      page.includes(`href="/posts/new?type=layer&amp;parent=${subject}"`),
      "Add Layer link",
    );
    assert.ok(!page.includes("(add)"), "no made-up layer list");
    const form = await open(base, ada, `/posts/new?type=layer&parent=${subject}`);
    assert.ok(form.includes('name="title"'), "the Add Layer form asks for a title");
    assert.ok(!form.includes("Kind of layer"), "no made-up layer kinds");
    const layer = await post(base, ada, "layer", "What renters say", subject);
    page = await open(base, ada, `/posts/${subject}`);
    assert.ok(
      page.includes(`<a href="/posts/${layer}">What renters say</a>`),
      "layer listed by title",
    );
    const onLayer = await open(base, ada, `/posts/${layer}`);
    assert.ok(
      onLayer.includes(`href="/posts/${subject}">Public / Main Layer</a>`),
      "main layer link",
    );
    assert.ok(
      onLayer.includes(`<a href="/posts/${layer}">What renters say</a>`),
      "menu on the layer",
    );
  } finally {
    await rig.stop();
  }
});
