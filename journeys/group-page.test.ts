// Uses one group's page the way people would, as on the old site: asking to join, the owner's
// Request List, Members and Invite Users pop-ups, Join Group from an invitation, leaving, the
// bell's Group Notifications, and the notices each person gets.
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

function noteOf(to: string): string {
  return decodeURIComponent(to.split("note=")[1] ?? "");
}

test("one group's page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");
    const cy = await join(base, "cy");
    const made = await send(base, ada, "/groups/new", {
      name: "River crew",
      about: "Cleaning the river",
      join: "request",
    });
    const groupAt = made.split("?")[0] ?? "";
    // Anyone sees the card and the top row.
    let page = await open(base, { jar: new Map() }, groupAt);
    assert.ok(page.includes("Show group") && page.includes("Back to Groups"), "heading and back");
    assert.ok(page.includes("<dd>River crew</dd>") && page.includes("<dd>ada</dd>"), "card");
    assert.ok(page.includes("<dd>Cleaning the river</dd>"), "content");
    assert.ok(page.includes("Topics:") && page.includes("Tasks:"), "sections");
    assert.ok(page.includes("Add Layer") && !page.includes("Request to Join"), "visitor row");
    // Bea asks to join; the owner hears about it and finds her in the Request List.
    page = await open(base, bea, groupAt);
    assert.ok(page.includes("Request to Join"), "join button");
    let to = await send(base, bea, `${groupAt}/join`, {});
    assert.equal(noteOf(to), "Request has been sent successfully.");
    page = await open(base, bea, groupAt);
    assert.ok(!page.includes("Request to Join"), "asked once");
    page = await open(base, ada, "/notifications");
    assert.ok(page.includes("bea requested to join River crew group"), "owner told");
    page = await open(base, ada, groupAt);
    assert.ok(page.includes('href="#request"') && page.includes('id="request"'), "Request List");
    assert.ok(page.includes('href="#invite"') && page.includes("Invite Users"), "Invite Users");
    assert.ok(page.includes(">Edit</a>"), "owner edits");
    assert.ok(page.includes("See all members (1)"), "Request List links to members");
    const bid = /answer\/([0-9a-z]{26})\/yes/.exec(page)?.[1] ?? "";
    // The owner says yes right inside the notice, as on the old site, and the buttons go.
    page = await open(base, ada, "/notifications");
    assert.ok(
      page.includes("Accept Request") && page.includes('href="/posts/by/bea">View profile'),
      "buttons",
    );
    to = await send(base, ada, `${groupAt}/answer/${bid}/yes`, { back: "/notifications" });
    assert.equal(to, "/notifications?note=Request%20accepted.");
    page = await open(base, ada, "/notifications");
    assert.ok(!page.includes("Accept Request"), "answered notices lose their buttons");
    page = await open(base, bea, "/notifications");
    assert.ok(page.includes("ada accepted your request to join River crew group"), "bea told");
    page = await open(base, ada, groupAt);
    assert.ok(page.includes('id="members"'), "Members pop-up");
    assert.ok(page.includes('href="/posts/by/bea">bea</a>'), "member listed");
    // The owner invites Cy, who joins from the group's page.
    assert.ok(page.includes(">cy</h5>"), "cy can be invited");
    page = await open(base, ada, `${groupAt}?q=zz`);
    assert.ok(!page.includes(">cy</h5>"), "search narrows the list");
    page = await open(base, ada, `${groupAt}?q=cy`);
    const cid = /invite\/([0-9a-z]{26})"/.exec(page)?.[1] ?? "";
    to = await send(base, ada, `${groupAt}/invite/${cid}`, {});
    assert.equal(noteOf(to), "Invitation sent to cy.");
    to = await send(base, ada, `${groupAt}/invite/${cid}`, {});
    assert.equal(noteOf(to), "User is already invited to this group.");
    page = await open(base, cy, "/notifications");
    assert.ok(page.includes("ada has invited you to join River crew group"), "cy told");
    assert.ok(
      page.includes("Accept Invitation") && page.includes("Reject Invitation"),
      "invite buttons",
    );
    page = await open(base, cy, groupAt);
    assert.ok(page.includes("Join Group") && !page.includes("Request to Join"), "Join Group");
    to = await send(base, cy, `${groupAt}/accept-invite`, { back: "/notifications" });
    assert.equal(noteOf(to), "You have joined the group as a member.");
    page = await open(base, cy, "/notifications");
    assert.ok(!page.includes("Accept Invitation"), "invitation answered");
    // A member sees Leave Group and the bell; leaving cannot be undone by asking again.
    page = await open(base, bea, groupAt);
    assert.ok(page.includes("Leave Group"), "leave button");
    assert.ok(page.includes(`${groupAt}/notifications`), "bell");
    page = await open(base, bea, `${groupAt}/notifications`);
    assert.ok(page.includes("Group Notifications"), "bell page");
    assert.ok(page.includes("You requested to join"), "own request listed");
    assert.ok(page.includes("cy</a> joined"), "joins listed");
    to = await send(base, bea, `${groupAt}/leave`, {});
    assert.equal(noteOf(to), "You have left the group.");
    page = await open(base, bea, groupAt);
    assert.ok(!page.includes("Request to Join") && !page.includes("Leave Group"), "no way back");
    await send(base, bea, `${groupAt}/join`, {});
    page = await open(base, ada, groupAt);
    assert.ok(!page.includes('id="request"'), "leaving then asking again does nothing");
    page = await open(base, ada, "/notifications");
    assert.ok(page.includes("bea left the River crew group"), "owner told about leaving");
    // Topics: anyone signed in writes one; replies sit under it; only the writer edits or
    // deletes. Five show at a time, newest first.
    const gid = groupAt.split("/").pop() ?? "";
    to = await send(base, cy, `/topics/${gid}/add`, { body: "First topic" });
    assert.equal(to, `${groupAt}#topics`);
    page = await open(base, bea, groupAt);
    assert.ok(page.includes('id="topics" open') && page.includes("First topic"), "topic shown");
    const tid =
      /topics\/[0-9a-z]{26}\/([0-9a-z]{26})\/edit/.exec(await open(base, cy, groupAt))?.[1] ?? "";
    await send(base, bea, `/topics/${gid}/add`, { body: "A reply", parent: tid });
    page = await open(base, ada, groupAt);
    assert.ok(page.includes('class="replies"') && page.includes("A reply"), "reply shown");
    const notMine = await fetch(`${base}/topics/${gid}/${tid}/delete`, {
      method: "POST",
      redirect: "manual",
      headers: { cookie: cookie(bea) },
    });
    assert.equal(notMine.status, 404, "only the writer deletes");
    to = await send(base, cy, `/topics/${gid}/${tid}/edit`, { body: "First topic, edited" });
    assert.equal(noteOf(to.replace("#topics", "")), "Topic was successfully updated.");
    for (const n of [2, 3, 4, 5, 6])
      await send(base, cy, `/topics/${gid}/add`, { body: `Topic ${n}` });
    page = await open(base, ada, groupAt);
    assert.ok(page.includes("Topic 6") && !page.includes("First topic, edited"), "five newest");
    page = await open(base, ada, `${groupAt}?page=2`);
    assert.ok(page.includes("First topic, edited"), "older ones on page 2");
    to = await send(base, cy, `/topics/${gid}/${tid}/delete`, {});
    assert.equal(noteOf(to.replace("#topics", "")), "Topic successfully deleted.");
    // Tasks: a new task lands under Available Tasks as a card; its pop-up shows the details;
    // a member moves it along, its writer gives it to a member, people comment.
    page = await open(base, cy, groupAt);
    assert.ok(page.includes('href="#new-task"') && page.includes("Create New Task"), "Add New");
    to = await send(base, cy, `/task-cards/new/${gid}`, {
      title: "Pick up trash",
      description: "Along the east bank",
      priority: "Pressing",
      hours: "2.5",
      skills: "Walking, Bags, Gloves",
      check_back_date: "2026-12-20",
    });
    assert.equal(noteOf(to.replace("#tasks", "")), "Task was successfully created.");
    page = await open(base, ada, groupAt);
    const task = /href="#task-([0-9a-z]{26})"/.exec(page)?.[1] ?? "";
    assert.ok(task !== "", "card links to its pop-up");
    assert.ok(page.includes('id="tasks" open') && page.includes("2.5 hrs"), "card");
    assert.ok(
      page.includes("Est. Finish: Dec 20, 2026") && page.includes("+1</span>"),
      "card details",
    );
    assert.ok(
      page.includes("Currently assigned to") === false && page.includes("Not assigned."),
      "pop-up",
    );
    to = await send(base, ada, `/task-cards/${task}/status`, { status: "Under Progress" });
    assert.equal(to, `${groupAt}?note=Task%20was%20successfully%20updated.#task-${task}`);
    to = await send(base, bea, `/task-cards/${task}/status`, { status: "Completed Tasks" });
    assert.match(noteOf(to.split("#")[0] ?? ""), /Only the group's members/);
    const aid =
      /<option value="([0-9a-z]{26})">ada<\/option>/.exec(await open(base, cy, groupAt))?.[1] ?? "";
    await send(base, cy, `/task-cards/${task}/assign`, { assignee: aid });
    await send(base, ada, `/task-cards/${task}/assign`, { assignee: "" });
    page = await open(base, ada, groupAt);
    assert.ok(
      page.includes("Currently assigned to: <strong>ada</strong>"),
      "assigned by its writer",
    );
    await send(base, ada, `/task-cards/${task}/comment`, { body: "On it" });
    page = await open(base, cy, `/task-cards/${task}`);
    assert.ok(page.includes("Back to Group") && page.includes("Posted by ada"), "details page");
    page = await open(base, cy, `/task-cards/${task}/edit`);
    assert.ok(page.includes("Update Task") && page.includes("Destroy"), "edit page");
    to = await send(base, cy, `/task-cards/${task}/edit`, {
      title: "Pick up more trash",
      hours: "3",
      priority: "Urgent",
      status: "Completed Tasks",
      city: "Portland",
    });
    assert.equal(noteOf(to.split("#")[0] ?? ""), "Task was successfully updated.");
    page = await open(base, ada, `/task-cards/${task}`);
    assert.ok(page.includes("Pick up more trash") && page.includes("Portland"), "edited");
    to = await send(base, ada, `/task-cards/${task}/delete`, {});
    assert.equal(to, `/task-cards/${task}`, "only the writer destroys");
    to = await send(base, cy, `/task-cards/${task}/delete`, {});
    assert.equal(noteOf(to.replace("#tasks", "")), "Task was successfully destroyed.");
    // Layers: Add Layer makes a group under this one; its page says Layer, goes Back, and the
    // Layers menu offers Default Layer.
    page = await open(base, bea, `/groups/new?layer_of=${gid}`);
    assert.ok(page.includes(`name="layer_of" value="${gid}"`), "layer form");
    const layerAt =
      (
        await send(base, bea, "/groups/new", { name: "Night shift", about: "", layer_of: gid })
      ).split("?")[0] ?? "";
    page = await open(base, ada, layerAt);
    assert.ok(
      page.includes('<h1 class="center">Layer</h1>') && page.includes(">Default Layer</a>"),
      "layer page",
    );
    assert.ok(page.includes(`href="${groupAt}">`) && !page.includes("Back to Groups"), "Back");
    page = await open(base, ada, groupAt);
    assert.ok(page.includes(`href="${layerAt}">Night shift</a>`), "layer in the menu");
    page = await open(base, ada, "/groups");
    assert.ok(!page.includes("Night shift"), "layers stay off the Group List");
    // Edit Group and Destroy: only the owner.
    page = await open(base, ada, `${groupAt}/edit`);
    assert.ok(
      page.includes("Edit Group") && page.includes("Update Group") && page.includes("Destroy"),
      "edit",
    );
    to = await send(base, cy, `${groupAt}/edit`, { name: "Taken over" });
    assert.equal(to, groupAt, "only the owner edits");
    to = await send(base, ada, `${groupAt}/edit`, {
      name: "River crew",
      about: "Cleaning the river, weekly",
    });
    assert.equal(noteOf(to), "Group was successfully updated.");
    page = await open(base, ada, groupAt);
    assert.ok(page.includes("<dd>Cleaning the river, weekly</dd>"), "edited");
    // The first bytes of a PNG picture are all the site checks.
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const fd = new FormData();
    fd.set("name", "River crew");
    fd.set("about", "Cleaning the river, weekly");
    fd.set("logo", new Blob([png], { type: "image/png" }), "logo.png");
    await fetch(`${base}${groupAt}/edit`, {
      method: "POST",
      body: fd,
      redirect: "manual",
      headers: { cookie: cookie(ada) },
    });
    page = await open(base, ada, groupAt);
    assert.ok(page.includes(`src="${groupAt}/logo"`), "logo shown");
    assert.equal((await fetch(`${base}${groupAt}/logo`)).headers.get("content-type"), "image/png");
    // Others cannot answer requests or read the bell page.
    to = await send(base, cy, `${groupAt}/answer/${bid}/yes`, {});
    assert.equal(to, groupAt, "only the owner answers");
    const r = await fetch(`${base}${groupAt}/notifications`, { redirect: "manual" });
    assert.match(r.headers.get("location") ?? "", /not%20authorized/);
    to = await send(base, ada, `${groupAt}/delete`, {});
    assert.equal(to, "/groups?note=Group%20was%20successfully%20destroyed.");
    assert.equal((await fetch(base + layerAt)).status, 404, "its layers go too");
  } finally {
    await rig.stop();
  }
});
