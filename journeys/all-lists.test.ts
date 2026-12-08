// Opens the old All Subjects, All Problems, All Ideas and All Layers lists, the way a person
// would, and checks each shows every post of its type in the old post list, with its buttons.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";

type Person = { jar: Map<string, string> };

function cookie(p: Person): string {
  return [...p.jar].map(([k, v]) => `${k}=${v}`).join("; ");
}

async function send(base: string, p: Person, path: string, form: Record<string, string>) {
  const r = await fetch(base + path, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded", cookie: cookie(p) },
    body: new URLSearchParams(form).toString(),
  });
  for (const line of r.headers.getSetCookie()) {
    const [pair] = line.split(";");
    const at = (pair ?? "").indexOf("=");
    if (at > 0) p.jar.set((pair ?? "").slice(0, at), (pair ?? "").slice(at + 1));
  }
  return r.headers.get("location") ?? "";
}

async function open(base: string, p: Person, path: string): Promise<string> {
  return (await fetch(base + path, { headers: { cookie: cookie(p) } })).text();
}

test("the old All lists show every post of their type", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  try {
    const ada: Person = { jar: new Map() };
    const password = `Aa1!${randomBytes(18).toString("base64url")}`;
    await send(base, ada, "/accounts/sign-up", {
      name: "ada",
      email: "ada@example.org",
      password,
      password_confirmation: password,
    });
    const make = async (type: string, title: string, parent = "") =>
      (await send(base, ada, "/posts/new", { type, parent, layer: "", title, body: title }))
        .split("/")
        .pop() ?? "";

    // Empty lists say so.
    let page = await open(base, ada, "/posts/all_problems");
    assert.match(page, /There are no Problems created yet/);

    const subject = await make("subject", "Clean rivers in Portland");
    const problem = await make("problem", "Street runoff", subject);
    await make("idea", "Rain gardens on every block", problem);
    await make("layer", "What renters say", subject);

    // All Subjects: the old heading said Idea; each Subject has its Problems button.
    page = await open(base, ada, "/posts/all_areas");
    assert.match(page, /<b>Idea<\/b>/);
    assert.match(page, /Subject: <\/span>/);
    assert.match(page, /Clean rivers in Por/);
    assert.match(page, new RegExp(`href="/posts/${subject}/problems"`));
    assert.match(page, /href="\/posts\/new\?type=subject">Create Subject Post/);
    assert.match(page, /href="\/posts\?post_type=subject">Back/);

    page = await open(base, ada, "/posts/all_problems");
    assert.match(page, /<b>Problem<\/b>/);
    assert.match(page, /Street runoff/);
    assert.doesNotMatch(page, /Rain gardens/);
    assert.match(page, /Create Problem Post/);

    page = await open(base, ada, "/posts/all_ideas");
    assert.match(page, /Rain gardens on every/);
    assert.match(page, /Create Idea Post/);

    // All Layers: headed Layout, no Create button.
    page = await open(base, ada, "/posts/all_layers");
    assert.match(page, /<b>Layout<\/b>/);
    assert.match(page, /What renters say/);
    assert.doesNotMatch(page, /Create .* Post/);

    // A comment from the list comes back to the list.
    await send(base, ada, `/posts/${problem}/comment`, {
      body: "Seen on 82nd",
      back: "/posts/all_problems",
    });
    page = await open(base, ada, "/posts/all_problems");
    assert.match(page, /Seen on 82nd/);
  } finally {
    await rig.stop();
  }
});
