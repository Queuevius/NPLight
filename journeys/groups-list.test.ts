// Opens the Group List the way people would and checks it works like the old site's: the table
// of groups and admins, Request to Join, My Groups, and logging in as a group.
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
    password: `Aa1!${randomBytes(18).toString("base64url")}`,
  });
  return p;
}

test("the Group List: browse, search, join and act as a group", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");
    const made = await send(base, ada, "/groups/new", {
      name: "River crew",
      about: "",
      join: "request",
    });
    const groupAt = made.split("?")[0] ?? "";
    // A person's first group also opens the pop-up about mod aids (LNP28).
    assert.ok(
      made.endsWith("?note=Group%20was%20successfully%20created.#mod-aid-hello"),
      "created note",
    );
    assert.match(groupAt, /^\/groups\/[0-9a-z]{26}$/);
    await send(base, bea, "/groups/new", {
      name: "Seed library",
      about: "Swapping seeds",
      join: "open",
    });
    // A visitor sees a card for each group: name, size, admin and what it is about.
    const seen = await open(base, { jar: new Map() }, "/groups");
    assert.ok(seen.includes("<h1>Group List</h1>"), "heading");
    assert.ok(
      seen.includes('class="card group-row"') && seen.includes("1 member - 0 open tasks"),
      "cards",
    );
    assert.ok(seen.includes("<p>Swapping seeds</p>"), "about shown");
    let found = await open(base, { jar: new Map() }, "/groups?q=seed");
    assert.ok(found.includes("Seed library") && !found.includes("River crew"), "search by name");
    found = await open(base, { jar: new Map() }, "/groups?q=swapping");
    assert.ok(found.includes("Seed library"), "search by what it is about");
    found = await open(base, { jar: new Map() }, "/groups?q=nothing-like-it");
    assert.ok(found.includes("No groups match"), "nothing found");
    assert.ok(seen.includes(`href="${groupAt}">River crew</a>`), "group link");
    assert.ok(seen.includes('href="/posts/by/ada">ada</a>'), "admin link");
    assert.ok(!seen.includes("Request to Join"), "no buttons for visitors");
    // Someone else asks to join from the list, and sees the request is pending.
    let list = await open(base, bea, "/groups");
    assert.ok(list.includes("Request to Join"), "join button");
    assert.ok(list.includes("Add New Group") && list.includes("My Groups"), "top buttons");
    assert.ok(list.includes("Bea (as individual)"), "Select Group picker");
    const back = await send(base, bea, `${groupAt}/join`, { back: "/groups" });
    assert.equal(back, "/groups?note=Request%20has%20been%20sent%20successfully.");
    list = await open(base, bea, "/groups");
    assert.ok(list.includes("Request pending"), "pending request");
    // The admin's own group is under My Groups, where they can log in as the group.
    list = await open(base, ada, "/groups");
    assert.ok(!list.includes(`href="${groupAt}"`), "own groups are left out of All Groups");
    list = await open(base, ada, "/groups?user=me");
    assert.ok(list.includes(`href="${groupAt}"`) && list.includes("All Groups"), "My Groups");
    assert.ok(list.includes(">Login</button>"), "Login as the group");
    const groupId = groupAt.split("/").pop() ?? "";
    await send(base, ada, "/groups/act-as", { group: groupId, back: "/groups" });
    list = await open(base, ada, "/groups?user=me");
    assert.ok(list.includes(">Logout</button>"), "Logout when acting as the group");
  } finally {
    await rig.stop();
  }
});
