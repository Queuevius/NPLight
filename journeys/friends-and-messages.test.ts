// Uses friends, Block and messages the way people would and checks they work like the old
// site's: Add Friend with a personal message (the other person is told), Request Sent, the
// Friend Request page with Accept and Delete, All Friends with its count and search, Unfriend,
// Block and Unblock (a blocked person's messages stay hidden), Message opening one
// conversation for two people, Send, the Conversations page, and the chat button's menu.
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

async function join(base: string, name: string): Promise<Person> {
  const p: Person = { jar: new Map() };
  await send(base, p, "/accounts/sign-up", {
    name,
    email: `${name}@example.org`,
    password: `Aa1!${randomBytes(18).toString("base64url")}`,
  });
  return p;
}

test("friends, Block and messages work like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const ben = await join(base, "ben");
    const idOf = async (name: string) => {
      const [row] = await db.sql<{ person_id: string }[]>`
        select person_id from accounts_people where name = ${name}
      `;
      return row?.person_id ?? "";
    };
    const adaId = await idOf("ada");
    const benId = await idOf("ben");

    // Ben's Wall, seen by Ada: Add Friend, Message and Block under his name.
    let page = await open(base, ada, `/posts/wall?uuid=${benId}`);
    assert.match(
      page,
      new RegExp(`href="/messages/add\\?uuid=${benId}"[^>]*>[\\s\\S]*?Add Friend`),
    );
    assert.match(page, /action="\/messages\/start"[\s\S]*?Message/);
    assert.match(page, /action="\/messages\/block"[\s\S]*?Block/);
    assert.match(page, /href="\/friends\?uuid=[^"]+"[^>]*>[\s\S]*?All Friends/);
    // On your own Wall: no buttons, and Requests with its count.
    page = await open(base, ada, "/posts/wall");
    assert.doesNotMatch(page, /action="\/messages\/block"/);
    assert.match(page, /href="\/friend_request"[^>]*>[\s\S]*?Requests[\s\S]*?side-count">0</);

    // Add Friend: the form, then Send.
    page = await open(base, ada, `/messages/add?uuid=${benId}`);
    assert.match(page, /Send a connection request to ben/);
    assert.match(page, /placeholder="Include a personal message"/);
    let to = await send(base, ada, "/messages/add", { to: benId, note: "Hi Ben" });
    assert.match(decodeURIComponent(to), /Connection request was successfully sent to ben\./);
    page = await open(base, ada, to);
    assert.match(page, /Connection request was successfully sent to ben\./);
    page = await open(base, ada, `/posts/wall?uuid=${benId}`);
    assert.match(page, /disabled[^>]*>[\s\S]*?Request Sent/);

    // Ben is told, sees Accept Request on Ada's Wall, and the request on Friend Request.
    page = await open(base, ben, "/notifications");
    assert.match(page, /ada has send a Friend Request/);
    page = await open(base, ben, `/posts/wall?uuid=${adaId}`);
    assert.match(page, /Accept Request/);
    page = await open(base, ben, "/messages/requests");
    assert.match(page, /Friend Request:/);
    assert.match(page, new RegExp(`href="/posts/feed\\?uuid=${adaId}">ada<`));
    const [ask] = await db.sql<{ id: string }[]>`select id from messages_requests`;
    to = await send(base, ben, "/messages/accept", { request: ask?.id ?? "" });
    assert.match(decodeURIComponent(to), /You are now connected with ada\./);

    // All Friends: the friend's card with its count and buttons; Ada's count is 1.
    page = await open(base, ben, "/messages/friends");
    assert.match(page, /<b>Friends<\/b>/);
    assert.match(page, new RegExp(`href="/posts/wall\\?uuid=${adaId}">ada<`));
    assert.match(page, /1 Connections/);
    assert.match(page, /Unfriend/);
    page = await open(base, ada, "/posts/wall");
    assert.match(page, /All Friends[\s\S]*?side-count">1</);
    // The search finds anyone by name, not only friends.
    const cara = await join(base, "cara");
    page = await open(base, ben, "/messages/friends?q=car");
    assert.match(page, />cara</);
    assert.match(page, /Add Friend/);

    // Delete on a request.
    const caraId = await idOf("cara");
    await db.sql`
      insert into messages_requests (id, asker_id, target_id, note)
      values ('rq00000000000000000000000a', ${caraId}, ${benId}, 'hello')
    `;
    to = await send(base, ben, "/messages/reject", { request: "rq00000000000000000000000a" });
    assert.match(decodeURIComponent(to), /Connection request has been rejected\./);
    const [rej] = await db.sql<{ status: string }[]>`
      select status from messages_requests where id = 'rq00000000000000000000000a'
    `;
    assert.equal(rej?.status, "rejected");

    // Message opens one conversation, the same one from either side.
    to = await send(base, ada, "/messages/start", { to: benId });
    assert.match(to, /^\/messages\/c\/[0-9a-z]+$/);
    const again = await send(base, ben, "/messages/start", { to: adaId });
    assert.equal(again, to);
    page = await open(base, ada, to);
    assert.match(page, /Find a friend/);
    assert.match(page, /Conversations/);
    assert.match(page, /To: <span class="name">ben<\/span>/);
    assert.match(page, /placeholder="Write your reply here\.\.\."/);
    const conversation = to.split("/").pop() ?? "";
    await send(base, ada, "/messages/send", { conversation, body: "Hello Ben" });
    page = await open(base, ada, to);
    assert.match(page, /class="chat-right"[\s\S]*?Hello Ben/);

    // Ben's chat button shows the unread conversation; opening it reads it.
    page = await open(base, ben, "/posts/wall");
    assert.match(page, /<summary title="Messages" class="unread">/);
    assert.match(page, /class="chat-entry" href="\/messages\/c\/[^"]+"[\s\S]*?Hello Ben/);
    page = await open(base, ben, "/messages");
    assert.match(page, /class="chat-left"[\s\S]*?Hello Ben/);
    page = await open(base, ben, "/posts/wall");
    assert.match(page, /<summary title="Messages" class="">/);

    // Only the two people may open or write in a conversation.
    const stranger = await fetch(`${base}${to}`, { headers: { cookie: cookie(cara) } });
    assert.notEqual(stranger.status, 200);

    // Block hides Ada's messages for Ben; Unblock brings them back.
    to = await send(base, ben, "/messages/block", { uuid: adaId });
    assert.match(decodeURIComponent(to), /User blocked successfully\./);
    page = await open(base, ben, to);
    assert.match(page, /User blocked successfully\./);
    assert.match(page, /action="\/messages\/unblock"[\s\S]*?Unblock/);
    page = await open(base, ben, "/messages");
    assert.doesNotMatch(page, /class="chat-left"/);
    to = await send(base, ben, "/messages/unblock", { uuid: adaId });
    assert.match(decodeURIComponent(to), /User unblocked successfully\./);
    page = await open(base, ben, "/messages");
    assert.match(page, /class="chat-left"[\s\S]*?Hello Ben/);

    // Unfriend, back to the Wall with the old notice.
    to = await send(base, ben, "/messages/unfriend", { uuid: adaId, redirect: "friend" });
    assert.equal(to.split("?")[0], "/posts/wall");
    assert.match(decodeURIComponent(to), /You and ada are no longer friends/);
    page = await open(base, ben, "/messages/friends");
    assert.doesNotMatch(page, /1 Connections/);

    // A name copied over from the old site, with a capital and a space, opens that Wall.
    await db.sql`
      insert into accounts_people (person_id, name) values ('tb00000000000000000000000a', 'Tony B')
    `;
    const tony = await fetch(`${base}/posts/by/Tony%20B`, { redirect: "manual" });
    assert.equal(tony.headers.get("location"), "/posts/wall?uuid=tb00000000000000000000000a");
    page = await open(base, ada, "/posts/wall?uuid=tb00000000000000000000000a");
    assert.match(page, /<h4>Tony B<\/h4>/);

    // Visitors are sent to sign in.
    const visitor = await fetch(`${base}/messages`, { redirect: "manual" });
    assert.match(visitor.headers.get("location") ?? "", /^\/accounts\/sign-in(\?|$)/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
