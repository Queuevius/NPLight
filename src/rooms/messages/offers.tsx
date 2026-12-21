// Room 7: Friends and messages. The old site's friends (Add Friend, friend requests, All Friends,
// Unfriend), Block, and its private messages between two people (Conversations), with the
// chat button in the top bar and the profile sidebar the Wall and these pages share.
import type { Context } from "hono";
import type { Child } from "hono/jsx";
import type { Kit, Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { isId, newId } from "../../core/ids/offers.ts";
import { actorOf, allowed, type Actor } from "../../core/permissions/offers.ts";
import { Hidden, Icon, Modal, STAMP } from "../../theme/offers.tsx";
import {
  canInvite,
  everyone,
  nameOf,
  peopleMatching,
  PersonPicture,
  screen,
} from "../accounts/offers.tsx";
import { notifyPerson } from "../notifications/offers.tsx";
import { receptionButton } from "../assistants/offers.tsx";

const PER_PAGE = 12;
const MAX_MESSAGE = 5000;
const MAX_NOTE = 2000;

function text(form: Record<string, unknown>, key: string): string {
  const v = form[key];
  return typeof v === "string" ? v : "";
}

// Only an address on this site, never somewhere else.
function local(address: string): string {
  return address.startsWith("/") && !address.startsWith("//") ? address : "";
}

// An address with the old site's notice added, shown on the page it opens.
function noted(address: string, note: string): string {
  const join = address.includes("?") ? "&" : "?";
  return `${address}${join}note=${encodeURIComponent(note)}`;
}

// The page the person came from, if it is on this site.
function cameFrom(c: Context): string {
  try {
    const u = new URL(c.req.header("referer") ?? "");
    if (u.host !== new URL(c.req.url).host) return "";
    return local(u.pathname + u.search);
  } catch {
    return "";
  }
}

function wallOf(personId: string): string {
  return `/posts/wall?uuid=${personId}`;
}

// The time of a message as the old site shows it, such as " 3:05 PM".
function hourOf(at: Date): string {
  const h = at.getUTCHours();
  const m = String(at.getUTCMinutes()).padStart(2, "0");
  return `${String(h % 12 === 0 ? 12 : h % 12).padStart(2, " ")}:${m} ${h < 12 ? "AM" : "PM"}`;
}

// Private messages sent after a moment, oldest first, at most 100, for Yvonne's check (the
// phone alerts room). Tony (LNP22): "I want Yvonne to be able to read everything".
export type SentMessage = { id: string; personId: string; body: string; at: Date };

export async function messagesSince(db: Database, after: Date): Promise<SentMessage[]> {
  const rows = await db.sql<{ id: string; person_id: string; body: string; at: Date }[]>`
    select id, person_id, body, at from messages_items where at > ${after} order by at, id limit 100
  `;
  return rows.map((r) => ({ id: r.id, personId: r.person_id, body: r.body, at: r.at }));
}

// A conversation's newest messages, oldest first (Jolty reads them to answer, LNP50).
export async function lastMessages(
  db: Database,
  conversationId: string,
  count: number,
): Promise<SentMessage[]> {
  const rows = await db.sql<{ id: string; person_id: string; body: string; at: Date }[]>`
    select id, person_id, body, at from messages_items where conversation_id = ${conversationId}
    order by at desc, id desc limit ${count}
  `;
  return rows.reverse().map((r) => ({ id: r.id, personId: r.person_id, body: r.body, at: r.at }));
}

// Makes two people friends, as an accepted request does, unless they already are (Jolty
// befriends everyone once, LNP50d).
export async function makeFriends(db: Database, personId: string, friendId: string): Promise<void> {
  const have = await db.sql`
    select 1 from messages_friends
    where (person_id = ${personId} and friend_id = ${friendId})
      or (person_id = ${friendId} and friend_id = ${personId})
  `;
  if (have.length > 0) return;
  await db.sql`
    insert into messages_friends (person_id, friend_id) values (${personId}, ${friendId})
    on conflict do nothing
  `;
}

// Sends a message as an account with no sign-in (Jolty's answer, LNP50), the way Send does.
export async function sendAs(
  kit: Kit,
  conversationId: string,
  personId: string,
  body: string,
): Promise<void> {
  const itemId = newId();
  await kit.db.sql`
    insert into messages_items (id, conversation_id, person_id, body)
    values (${itemId}, ${conversationId}, ${personId}, ${body.slice(0, MAX_MESSAGE)})
  `;
  const by = { personId, throughAssistant: false };
  await kit.events.emit("messages.sent", by, null, { conversationId, messageId: itemId });
}

// Everyone this person is friends with.
export async function friendIds(db: Database, personId: string): Promise<string[]> {
  const rows = await db.sql<{ id: string }[]>`
    select friend_id as id, at from messages_friends where person_id = ${personId}
    union select person_id as id, at from messages_friends where friend_id = ${personId}
    order by at
  `;
  return [...new Set(rows.map((r) => r.id))];
}

// Everyone this person has blocked.
export async function blockedIds(db: Database, personId: string): Promise<string[]> {
  const rows = await db.sql<{ blocked_id: string }[]>`
    select blocked_id from messages_blocks where person_id = ${personId}
  `;
  return rows.map((r) => r.blocked_id);
}

async function areFriends(db: Database, a: string, b: string): Promise<boolean> {
  const rows = await db.sql`
    select 1 from messages_friends
    where (person_id = ${a} and friend_id = ${b}) or (person_id = ${b} and friend_id = ${a})
    limit 1
  `;
  return rows.length > 0;
}

async function pendingAsk(db: Database, asker: string, target: string): Promise<string | null> {
  const rows = await db.sql<{ id: string }[]>`
    select id from messages_requests
    where asker_id = ${asker} and target_id = ${target} and status = 'pending'
    order by at desc limit 1
  `;
  return rows[0]?.id ?? null;
}

async function hasBlocked(db: Database, personId: string, other: string): Promise<boolean> {
  const rows = await db.sql`
    select 1 from messages_blocks where person_id = ${personId} and blocked_id = ${other}
  `;
  return rows.length > 0;
}

async function waitingCount(db: Database, personId: string): Promise<number> {
  const rows = await db.sql<{ n: number }[]>`
    select count(*)::int as n from messages_requests where target_id = ${personId} and status = 'pending'
  `;
  return rows[0]?.n ?? 0;
}

type Tie = { state: "self" | "connected" | "sent" | "received" | "none"; requestId: string };

// How the viewer and this person are connected, as the old site's connection_status.
async function tieOf(db: Database, viewerId: string, personId: string): Promise<Tie> {
  if (viewerId === personId) return { state: "self", requestId: "" };
  if (await areFriends(db, viewerId, personId)) return { state: "connected", requestId: "" };
  const sent = await pendingAsk(db, viewerId, personId);
  if (sent !== null) return { state: "sent", requestId: sent };
  const got = await pendingAsk(db, personId, viewerId);
  if (got !== null) return { state: "received", requestId: got };
  return { state: "none", requestId: "" };
}

// A small form that is one button, as the old site's links that post.
function PostButton(props: {
  action: string;
  fields: Record<string, string>;
  cls: string;
  icon?: string;
  label: string;
  confirm?: boolean;
}) {
  return (
    <form class="inline-form" method="post" action={props.action}>
      {Object.entries(props.fields).map(([k, v]) => (
        <Hidden name={k} value={v} />
      ))}
      <button
        type="submit"
        class={props.cls}
        onclick={props.confirm === true ? "return confirm('Are you sure?')" : undefined}
      >
        {props.icon === undefined ? null : <Icon name={props.icon} />} {props.label}
      </button>
    </form>
  );
}

// The buttons under a person's name in the profile sidebar (shared/_connection_buttons):
// Add Friend, Request Sent, Accept Request or Unfriend, then Message and Block or Unblock.
async function connectionButtons(db: Database, viewerId: string | null, personId: string) {
  if (viewerId === null) {
    return (
      <div class="tie-buttons">
        <a class="button button-main full" href={`/messages/add?uuid=${personId}`}>
          <Icon name="bi-person-plus" /> Add Friend
        </a>
      </div>
    );
  }
  const tie = await tieOf(db, viewerId, personId);
  if (tie.state === "self") return null;
  const blocked = await hasBlocked(db, viewerId, personId);
  const full = "button full";
  return (
    <div class="tie-buttons">
      {tie.state === "sent" ? (
        <button class={`${full} button-plain`} type="button" disabled>
          <Icon name="bi-hourglass-split" /> Request Sent
        </button>
      ) : tie.state === "received" ? (
        <PostButton
          action="/messages/accept"
          fields={{ request: tie.requestId }}
          cls={`${full} button-success`}
          icon="bi-check-circle"
          label="Accept Request"
        />
      ) : tie.state === "connected" ? (
        <PostButton
          action="/messages/unfriend"
          fields={{ uuid: personId, redirect: "friend" }}
          cls={`${full} button-danger-full`}
          icon="bi-person-dash"
          label="Unfriend"
          confirm={true}
        />
      ) : (
        <a class={`${full} button-main`} href={`/messages/add?uuid=${personId}`}>
          <Icon name="bi-person-plus" /> Add Friend
        </a>
      )}
      <PostButton
        action="/messages/start"
        fields={{ to: personId }}
        cls={`${full} button-outline`}
        icon="bi-chat-dots"
        label="Message"
      />
      <PostButton
        action={blocked ? "/messages/unblock" : "/messages/block"}
        fields={{ uuid: personId }}
        cls={`${full} button-danger`}
        icon={blocked ? "bi-unlock" : "bi-lock"}
        label={blocked ? "Unblock" : "Block"}
      />
    </div>
  );
}

// The old profile sidebar (shared/_sidebar and _navigation_items): picture, name, the
// connection buttons, Friends with All Friends and Requests, then the person's pages. Pages
// this copy does not have yet show greyed, without a link.
export async function profileSidebar(
  db: Database,
  viewerId: string | null,
  personId: string,
  uuid: string,
  name: string,
  here = "",
): Promise<Child> {
  const mine = viewerId === personId;
  const u = uuid === "" ? "" : `?uuid=${uuid}`;
  const friends = (await friendIds(db, personId)).length;
  const asks = mine ? await waitingCount(db, personId) : 0;
  // Their receptionist (LNP38): yours to set up, or someone else's to ask when it's on.
  const reception = await receptionButton(db, viewerId, personId);
  const soon = "Not on NP Light yet";
  const item = (icon: string, label: string, href?: string, count?: number) =>
    href === undefined ? (
      <span class="side-item side-soon" title={soon}>
        <Icon name={icon} /> {label}
      </span>
    ) : (
      <a class={href.split("?")[0] === here ? "side-item active" : "side-item"} href={href}>
        <Icon name={icon} /> {label}
        {count === undefined ? null : <span class="side-count">{count}</span>}
      </a>
    );
  return (
    <div class="wall-side">
      <input class="side-toggle" id="side-toggle" type="checkbox" aria-label="Menu" />
      <label class="button side-menu" for="side-toggle">
        <Icon name="bi-list" /> Menu
      </label>
      <div class="side-body">
        <div class="side-face">
          <span class="side-picture">
            <PersonPicture personId={personId} cls="side-face-picture" onWall />
            {mine ? (
              <a class="side-camera" href="#update-profile-image" title="Update Profile Image">
                <Icon name="bi-camera" label="Update Profile Image" />
              </a>
            ) : null}
          </span>
          <h4>{name}</h4>
        </div>
        {mine ? (
          <Modal id="update-profile-image" title="Update Profile Image">
            <form method="post" action="/accounts/picture" enctype="multipart/form-data">
              <div class="form-group">
                <input
                  id="field-profile_image"
                  name="profile_image"
                  type="file"
                  accept="image/jpeg, image/png"
                  aria-label="Profile image"
                />
              </div>
              <div class="modal-footer">
                <button class="button button-main" type="submit">
                  Submit
                </button>
              </div>
            </form>
          </Modal>
        ) : null}
        {await connectionButtons(db, viewerId, personId)}
        <div class="side-list">
          <details class="side-friends">
            <summary class="side-item">
              <span>
                <Icon name="bi-people" /> Friends
              </span>
              <Icon name="bi-chevron-down" />
            </summary>
            {item("bi-person-check", "All Friends", `/friends${u}`, friends)}
            {mine ? item("bi-person-plus", "Requests", `/friend_request${u}`, asks) : null}
          </details>
          {reception === null ? null : item("bi-chat-dots", "Receptionist", reception)}
          {item("bi-award", "Impacts", `/impacts${u}`)}
          {item("bi-images", "Pictures", `/pictures${u}`)}
          {item("bi-info-circle", "About", `/about${u}`)}
          {item("bi-box-seam", "Have", `/posts/have${u}`)}
          {item("bi-cart", "Want", `/posts/want${u}`)}
          {item("bi-pin-map", "Tracking", `/tracking${u}`)}
          {item("bi-chat-dots", "Debate Tokens", `/debate_tokens${u}`)}
          {item("bi-question-circle", "Question Tokens", `/question_tokens${u}`)}
          {item("bi-journal", "Note Tokens", `/note_tokens${u}`)}
          {mine ? item("bi-gear", "Settings", "/Settings") : item("bi-gear", "Settings")}
          {item("bi-shield-lock", "2FA Settings")}
          {item("bi-book", "Tutorials", `/user_tutorials${u}`)}
          {(await canInvite(db, viewerId))
            ? item("bi-gift", "Invite Friend", "/users/invitation/new")
            : null}
        </div>
      </div>
    </div>
  );
}

// One of the old profile pages (profile/pictures, tracking and the like): the sidebar, then
// the page's own card. ?uuid= picks the person; without it, whoever is signed in. Here is the
// page's old address, which the sidebar marks as the page being shown.
export async function personScreen(
  c: Context,
  kit: Kit,
  title: string,
  here: string,
  main: (p: { personId: string; name: string; mine: boolean; actor: Actor }) => Promise<Child>,
) {
  const actor = await actorOf(kit.db, c);
  const uuid = (c.req.query("uuid") ?? "").trim().slice(0, 60);
  const personId = uuid === "" ? actor.personId : uuid;
  if (personId === null) return c.redirect("/accounts/sign-in", 303);
  const name = await nameOf(kit.db, personId);
  if (name === null) return c.notFound();
  const note = c.req.query("note");
  const shown = await main({ personId, name, mine: actor.personId === personId, actor });
  const body = (
    <div class="social-page">
      {note === undefined ? null : <p class="notice">{note.slice(0, 300)}</p>}
      <div class="social-box">
        <div class="wall-row">
          {await profileSidebar(kit.db, actor.personId, personId, uuid, name, here)}
          <div class="wall-main">
            <div class="card about-card">{shown}</div>
          </div>
        </div>
      </div>
    </div>
  );
  return screen(c, kit, title, body);
}

type Chat = {
  id: string;
  otherId: string;
  other: string;
  first: string;
  unread: boolean;
  last: Date;
};

// This person's conversations, the one with the newest message first.
async function chatsOf(db: Database, personId: string, words = ""): Promise<Chat[]> {
  const rows = await db.sql<
    { id: string; other_id: string; first: string; unread: number; last: Date }[]
  >`
    select c.id, o.person_id as other_id,
      coalesce((select i.body from messages_items i where i.conversation_id = c.id
        order by i.at limit 1), '') as first,
      (select count(*)::int from messages_items i where i.conversation_id = c.id
        and i.read_at is null and i.person_id <> ${personId}
        and i.person_id not in (select blocked_id from messages_blocks b where b.person_id = ${personId})
      ) as unread,
      coalesce((select max(i.at) from messages_items i where i.conversation_id = c.id), c.at) as last
    from messages_conversations c
    join messages_members m on m.conversation_id = c.id and m.person_id = ${personId}
    join messages_members o on o.conversation_id = c.id and o.person_id <> ${personId}
    order by last desc, c.id
    limit 200
  `;
  const want = words.toLowerCase();
  const chats: Chat[] = [];
  for (const r of rows) {
    const other = (await nameOf(db, r.other_id)) ?? "";
    if (want !== "" && !other.toLowerCase().includes(want)) continue;
    chats.push({
      id: r.id,
      otherId: r.other_id,
      other,
      first: r.first,
      unread: r.unread > 0,
      last: r.last,
    });
  }
  return chats;
}

// The chat button in the top bar (conversations/_chat_menu_section): a search box, each
// conversation with its first message and a dot when unread, then See All.
export async function chatMenu(db: Database, personId: string): Promise<Child> {
  const chats = await chatsOf(db, personId);
  const unread = chats.some((ch) => ch.unread);
  return (
    <li>
      <details class="drop">
        <summary title="Messages" class={unread ? "unread" : ""}>
          <Icon name="comment-dots" label="Messages" size="big" />
        </summary>
        <div class="drop-menu chat-drop">
          <form class="search" method="get" action="/messages">
            <input name="q" type="search" placeholder="Search" aria-label="Search conversations" />
            <button class="button button-plain small" type="submit" title="Search">
              <Icon name="search" label="Search" />
            </button>
          </form>
          {chats.slice(0, 20).map((ch) => (
            <a class="chat-entry" href={`/messages/c/${ch.id}`}>
              <span class="chat-face">
                <PersonPicture personId={ch.otherId} />
              </span>
              <span class="chat-words">
                <b>{ch.other}</b>
                <span class="meta chat-first">{ch.first}</span>
              </span>
              <span class={ch.unread ? "unread" : ""}></span>
            </a>
          ))}
          <a class="chat-all" href="/messages">
            See All
          </a>
        </div>
      </details>
    </li>
  );
}

type Item = { id: string; personId: string; body: string; at: Date };

export async function membersOf(db: Database, conversationId: string): Promise<string[]> {
  const rows = await db.sql<{ person_id: string }[]>`
    select person_id from messages_members where conversation_id = ${conversationId}
  `;
  return rows.map((r) => r.person_id);
}

function Message(props: { item: Item; mine: boolean }) {
  // The picture opens the person's Wall (LNP50e; Tony: "clicking on Jolty's profile pic
  // didn't take me anywhere").
  const face = (
    <a class="chat-face big" href={`/posts/wall?uuid=${encodeURIComponent(props.item.personId)}`}>
      <PersonPicture personId={props.item.personId} />
    </a>
  );
  const hour = <div class="chat-hour">{hourOf(props.item.at)}</div>;
  const words = <div class="chat-text">{props.item.body}</div>;
  return props.mine ? (
    <li class="chat-right">
      {hour}
      {words}
      {face}
    </li>
  ) : (
    <li class="chat-left">
      {face}
      {words}
      {hour}
    </li>
  );
}

// The old Conversations page (conversations/index): Find a friend, then the conversations on
// the left and the open one on the right with its messages and a reply box.
async function conversationsPage(c: Context, kit: Kit, actor: Actor, openId: string) {
  const me = actor.personId ?? "";
  const words = (c.req.query("q") ?? "").trim().slice(0, 100);
  const chats = await chatsOf(kit.db, me, words);
  const open = openId === "" ? chats[0] : chats.find((ch) => ch.id === openId);
  let items: Item[] = [];
  if (open !== undefined) {
    await kit.db.sql`
      update messages_items set read_at = now()
      where conversation_id = ${open.id} and read_at is null and person_id <> ${me}
    `;
    open.unread = false;
    const rows = await kit.db.sql<{ id: string; person_id: string; body: string; at: Date }[]>`
      select id, person_id, body, at from messages_items
      where conversation_id = ${open.id}
        and person_id not in (select blocked_id from messages_blocks where person_id = ${me})
      order by at, id
    `;
    items = rows.map((r) => ({ id: r.id, personId: r.person_id, body: r.body, at: r.at }));
  }
  const note = c.req.query("note");
  const body = (
    <div class="chat-page">
      {note === undefined ? null : <p class="notice">{note.slice(0, 300)}</p>}
      <h2 class="center">
        <b>Find a friend</b>
      </h2>
      <form class="friend-search" method="get" action="/messages/friends">
        <input name="q" type="text" placeholder="Search" aria-label="Search" />
        <button class="button button-plain big" type="submit">
          Go
        </button>
      </form>
      <div class="card chat-card">
        <h5 class="title">Conversations</h5>
        <div class="chat-row">
          <ul class="chat-people">
            {chats.length === 0 ? (
              <li class="chat-none">No conversations</li>
            ) : (
              chats.map((ch) => (
                <li>
                  <a
                    class={ch.id === open?.id ? "chat-person active" : "chat-person"}
                    href={`/messages/c/${ch.id}`}
                  >
                    <span class="chat-face">
                      <PersonPicture personId={ch.otherId} />
                    </span>
                    <span class="name">{ch.other}</span>
                    <span class={ch.unread ? "unread" : ""}></span>
                  </a>
                </li>
              ))
            )}
          </ul>
          {open === undefined ? (
            <div class="chat-open"></div>
          ) : (
            <div class="chat-open">
              <div class="selected-user">
                To: <span class="name">{open.other}</span>
              </div>
              <ul
                class="chat-box"
                id="chat-box"
                data-conversation={open.id}
                data-count={String(items.length)}
              >
                {items.map((it) => (
                  <Message item={it} mine={it.personId === me} />
                ))}
              </ul>
              <form class="chat-reply" method="post" action="/messages/send">
                <Hidden name="conversation" value={open.id} />
                <textarea
                  name="body"
                  required
                  cols={10}
                  placeholder="Write your reply here..."
                  aria-label="Write your reply here..."
                  data-send-box=""
                ></textarea>
                <button class="button button-main small" type="submit">
                  Send
                </button>
              </form>
              <script src={`/browser/send-box.js?v=${STAMP}`} defer></script>
              <script src={`/browser/chat-live.js?v=${STAMP}`} defer></script>
            </div>
          )}
        </div>
      </div>
    </div>
  );
  return screen(c, kit, "Conversations", body, { bare: true });
}

type Person = { personId: string; name: string };

// One person's card on the Friends page (profile/_friend_card_details): name, how many
// connections, then the buttons for how the viewer and they are connected.
async function friendCard(db: Database, viewerId: string | null, person: Person, small = false) {
  const count = (await friendIds(db, person.personId)).length;
  const grey = "button button-grey full";
  let buttons: Child = (
    <a class={grey} href={`/messages/add?uuid=${person.personId}`}>
      Add Friend
    </a>
  );
  if (viewerId !== null) {
    const tie = await tieOf(db, viewerId, person.personId);
    if (tie.state === "self") buttons = null;
    else {
      const first =
        tie.state === "sent" ? (
          <span class={grey}>Request Sent</span>
        ) : tie.state === "received" ? (
          <PostButton
            action="/messages/accept"
            fields={{ request: tie.requestId }}
            cls={grey}
            label="Accept"
          />
        ) : tie.state === "connected" ? (
          <PostButton
            action="/messages/unfriend"
            fields={{ uuid: person.personId, redirect: "current" }}
            cls={grey}
            label="Unfriend"
            confirm={true}
          />
        ) : (
          buttons
        );
      buttons = (
        <>
          {first}
          <PostButton
            action="/messages/start"
            fields={{ to: person.personId }}
            cls={grey}
            label="Message"
          />
        </>
      );
    }
  }
  return (
    <div class={small ? "friend-card small" : "friend-card"}>
      <span class="friend-picture">
        <PersonPicture personId={person.personId} />
      </span>
      <h5>
        <a href={wallOf(person.personId)}>{person.name}</a>
      </h5>
      <h6 class="meta">{count} Connections</h6>
      {buttons}
    </div>
  );
}

function Pages(props: { page: number; pages: number; link: (n: number) => string; near?: number }) {
  const { page, pages, link } = props;
  if (pages <= 1) return null;
  // The old pager's short form: four pages either side of this one, a gap for the rest.
  const near = props.near;
  if (near !== undefined) {
    const shown = Array.from({ length: pages }, (_, i) => i + 1).filter(
      (n) => Math.abs(n - page) <= near,
    );
    return (
      <nav class="pager">
        {page > 1 ? (
          <>
            <a href={link(1)}>&laquo; First</a> <a href={link(page - 1)}>&lsaquo; Prev</a>
          </>
        ) : null}
        {(shown[0] ?? 1) > 1 ? <span class="pager-gap">&hellip;</span> : null}
        {shown.map((n) =>
          n === page ? <span class="pager-here">{n}</span> : <a href={link(n)}>{n}</a>,
        )}
        {(shown[shown.length - 1] ?? pages) < pages ? (
          <span class="pager-gap">&hellip;</span>
        ) : null}
        {page < pages ? (
          <>
            <a href={link(page + 1)}>Next &rsaquo;</a> <a href={link(pages)}>Last &raquo;</a>
          </>
        ) : null}
      </nav>
    );
  }
  return (
    <nav class="pager">
      {page > 1 ? (
        <>
          <a href={link(1)}>&laquo; First</a> <a href={link(page - 1)}>&lsaquo; Prev</a>
        </>
      ) : null}
      {Array.from({ length: pages }, (_, i) => i + 1).map((n) =>
        n === page ? <span class="pager-here">{n}</span> : <a href={link(n)}>{n}</a>,
      )}
      {page < pages ? (
        <>
          <a href={link(page + 1)}>Next &rsaquo;</a> <a href={link(pages)}>Last &raquo;</a>
        </>
      ) : null}
    </nav>
  );
}

// The sidebar and a page beside it, as the old Friends and Friend Request pages.
async function withSidebar(
  kit: Kit,
  viewerId: string | null,
  personId: string,
  uuid: string,
  name: string,
  main: Child,
) {
  return (
    <div class="social-page">
      <div class="social-box">
        <div class="wall-row">
          {await profileSidebar(kit.db, viewerId, personId, uuid, name)}
          <div class="wall-main">{main}</div>
        </div>
      </div>
    </div>
  );
}

function pageOf(c: Context): number {
  return Math.max(1, Math.min(1000, Number(c.req.query("page")) || 1));
}

export const room: Room = {
  key: "messages",
  mount(router, kit) {
    // Delete account: this room's share of what the person made goes.
    kit.events.on("accounts.deleted", async (event) => {
      const p = event.data["person"];
      if (typeof p !== "string") return;
      await kit.db.sql`delete from messages_requests where asker_id = ${p} or target_id = ${p}`;
      await kit.db.sql`delete from messages_friends where person_id = ${p} or friend_id = ${p}`;
      await kit.db.sql`delete from messages_blocks where person_id = ${p} or blocked_id = ${p}`;
      await kit.db.sql`delete from messages_items where person_id = ${p}`;
      await kit.db.sql`delete from messages_members where person_id = ${p}`;
    });

    const signIn = (c: Context) => c.redirect("/accounts/sign-in", 303);
    const named = async (id: string) => (isId(id) ? await nameOf(kit.db, id) : null);

    // Conversations, the first one open.
    router.get("/", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null || !allowed(actor, "messages.befriend")) return signIn(c);
      return conversationsPage(c, kit, actor, "");
    });

    // Conversations, with this one open. Only the two people in it may open it.
    router.get("/c/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null) return signIn(c);
      const id = c.req.param("id");
      if (!isId(id)) return c.notFound();
      const members = await membersOf(kit.db, id);
      if (!allowed(actor, "messages.read", { ownerId: "", members })) return c.notFound();
      return conversationsPage(c, kit, actor, id);
    });

    // How many messages a conversation has, asked every few seconds by an open conversation
    // page (chat-live.js), so a new answer shows without reloading (LNP50d).
    router.get("/c/:id/count", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null) return c.json({ n: -1 }, 403);
      const id = c.req.param("id");
      if (!isId(id)) return c.notFound();
      const members = await membersOf(kit.db, id);
      if (!allowed(actor, "messages.read", { ownerId: "", members })) return c.notFound();
      const rows = await kit.db.sql<{ n: number }[]>`
        select count(*)::int as n from messages_items
        where conversation_id = ${id}
          and person_id not in (select blocked_id from messages_blocks where person_id = ${actor.personId})
      `;
      return c.json({ n: rows[0]?.n ?? 0 });
    });

    // Message: opens the conversation with this person, starting one if there is none.
    router.post("/start", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null || !allowed(actor, "messages.befriend")) return signIn(c);
      const to = text(await c.req.parseBody(), "to");
      if ((await named(to)) === null || to === actor.personId) return c.redirect("/messages", 303);
      const found = await kit.db.sql<{ id: string }[]>`
        select a.conversation_id as id from messages_members a
        join messages_members b on b.conversation_id = a.conversation_id
        where a.person_id = ${actor.personId} and b.person_id = ${to}
        order by a.conversation_id limit 1
      `;
      let id = found[0]?.id;
      if (id === undefined) {
        id = newId();
        await kit.db.sql`insert into messages_conversations (id) values (${id})`;
        await kit.db.sql`
          insert into messages_members (conversation_id, person_id)
          values (${id}, ${actor.personId}), (${id}, ${to})
        `;
      }
      return c.redirect(`/messages/c/${id}`, 303);
    });

    // Send, under a conversation.
    router.post("/send", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null) return signIn(c);
      const form = await c.req.parseBody();
      const id = text(form, "conversation");
      if (!isId(id)) return c.redirect("/messages", 303);
      const members = await membersOf(kit.db, id);
      if (!allowed(actor, "messages.send", { ownerId: "", members })) return c.notFound();
      const back = `/messages/c/${id}`;
      const said = text(form, "body").trim().slice(0, MAX_MESSAGE);
      if (said === "") return c.redirect(back, 303);
      const checked = await kit.doorIn.takeIn(said, "site");
      if (!checked.ok) return c.redirect(noted(back, "Your message was not sent."), 303);
      const itemId = newId();
      await kit.db.sql`
        insert into messages_items (id, conversation_id, person_id, body)
        values (${itemId}, ${id}, ${actor.personId}, ${checked.text})
      `;
      const by = { personId: actor.personId, throughAssistant: false };
      await kit.events.emit("messages.sent", by, null, { conversationId: id, messageId: itemId });
      if (actor.level === "admin" || actor.level === "master_admin") {
        const other = members.find((m) => m !== actor.personId) ?? "";
        const to = (await nameOf(kit.db, other)) ?? "";
        await kit.adminRecord.add({
          personId: actor.personId,
          level: actor.level,
          action: "send-message",
          note: `Sent a message to ${to}: ${checked.text}`.slice(0, 500),
        });
      }
      return c.redirect(back, 303);
    });

    // All Friends: a person's friends, 12 a page, or with a search, everyone whose name
    // matches (the old search_results).
    router.get("/friends", async (c) => {
      const actor = await actorOf(kit.db, c);
      const uuid = (c.req.query("uuid") ?? "").trim().slice(0, 60);
      const personId = uuid === "" ? actor.personId : uuid;
      if (personId === null) return signIn(c);
      const name = await named(personId);
      if (name === null) return c.notFound();
      const q = (c.req.query("q") ?? "").trim().slice(0, 100);
      let people: Person[];
      if (q !== "") {
        const found = await peopleMatching(kit.db, q);
        people = found.filter((p) => p.personId !== actor.personId);
      } else {
        people = [];
        for (const id of await friendIds(kit.db, personId)) {
          const n = await nameOf(kit.db, id);
          if (n !== null) people.push({ personId: id, name: n });
        }
      }
      const page = pageOf(c);
      const pages = Math.max(1, Math.ceil(people.length / PER_PAGE));
      const shown = people.slice((page - 1) * PER_PAGE, page * PER_PAGE);
      const link = (n: number) => {
        const s = new URLSearchParams();
        if (uuid !== "") s.set("uuid", uuid);
        if (q !== "") s.set("q", q);
        if (n > 1) s.set("page", String(n));
        const t = s.toString();
        return `/messages/friends${t === "" ? "" : `?${t}`}`;
      };
      const note = c.req.query("note");
      const main = (
        <>
          {note === undefined ? null : <p class="notice">{note.slice(0, 300)}</p>}
          <h2 class="center">
            <b>Friends</b>
          </h2>
          <form class="friend-search" method="get" action="/messages/friends">
            {uuid === "" ? null : <Hidden name="uuid" value={uuid} />}
            <input name="q" type="text" value={q} placeholder="Search" aria-label="Search" />
            <button class="button button-plain big" type="submit">
              Go
            </button>
          </form>
          <div class="friend-grid">
            {await Promise.all(shown.map((p) => friendCard(kit.db, actor.personId, p)))}
          </div>
          <Pages page={page} pages={pages} link={link} />
        </>
      );
      const view = await withSidebar(kit, actor.personId, personId, uuid, name, main);
      return screen(c, kit, "Friends", view, { bare: true });
    });

    // Friend Request: the requests waiting for the signed-in person, with Accept and Delete.
    router.get("/requests", async (c) => {
      const actor = await actorOf(kit.db, c);
      const me = actor.personId;
      if (me === null || !allowed(actor, "messages.befriend")) return signIn(c);
      const name = (await nameOf(kit.db, me)) ?? "";
      const asks = await kit.db.sql<{ id: string; asker_id: string }[]>`
        select id, asker_id from messages_requests
        where target_id = ${me} and status = 'pending'
        order by at, id
      `;
      const rows: { id: string; asker_id: string; name: string | null }[] = [];
      for (const r of asks) rows.push({ ...r, name: await nameOf(kit.db, r.asker_id) });
      const page = pageOf(c);
      const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE));
      const shown = rows.slice((page - 1) * PER_PAGE, page * PER_PAGE);
      const note = c.req.query("note");
      const main = (
        <>
          {note === undefined ? null : <p class="notice">{note.slice(0, 300)}</p>}
          <h4>Friend Request:</h4>
          <div class="friend-grid">
            {shown.map((r) => (
              <div class="friend-card">
                <span class="friend-picture">
                  <PersonPicture personId={r.asker_id} />
                </span>
                <h5>
                  <a href={`/posts/feed?uuid=${r.asker_id}`}>{r.name ?? ""}</a>
                </h5>
                <PostButton
                  action="/messages/accept"
                  fields={{ request: r.id }}
                  cls="button button-grey full"
                  label="Accept"
                />
                <PostButton
                  action="/messages/reject"
                  fields={{ request: r.id }}
                  cls="button button-grey full"
                  label="Delete"
                />
              </div>
            ))}
          </div>
          <Pages page={page} pages={pages} link={(n) => `/messages/requests?page=${n}`} />
        </>
      );
      const view = await withSidebar(kit, me, me, "", name, main);
      return screen(c, kit, "Friend Request", view, { bare: true });
    });

    // Add Friend: the old connection request form, a personal message and Send.
    router.get("/add", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null || !allowed(actor, "messages.befriend")) return signIn(c);
      const uuid = (c.req.query("uuid") ?? "").trim().slice(0, 60);
      const name = await named(uuid);
      if (name === null) {
        return c.redirect(
          noted("/messages/friends", "Something went wrong please try again."),
          303,
        );
      }
      const body = (
        <div class="chat-page">
          <form class="card friend-ask" method="post" action="/messages/add">
            <label for="field-note">Send a connection request to {name}</label>
            <textarea
              id="field-note"
              name="note"
              required
              cols={20}
              rows={10}
              placeholder="Include a personal message"
              autofocus
            ></textarea>
            <Hidden name="to" value={uuid} />
            <button class="button button-main big" type="submit">
              Send
            </button>
          </form>
        </div>
      );
      return screen(c, kit, "Add Friend", body, { bare: true });
    });

    router.post("/add", async (c) => {
      const actor = await actorOf(kit.db, c);
      const me = actor.personId;
      if (me === null || !allowed(actor, "messages.befriend")) return signIn(c);
      const form = await c.req.parseBody();
      const to = text(form, "to");
      const name = await named(to);
      const wrong = "Something went wrong please try again.";
      if (name === null || to === me) return c.redirect(noted("/messages/friends", wrong), 303);
      const said = text(form, "note").trim().slice(0, MAX_NOTE);
      const checked = said === "" ? null : await kit.doorIn.takeIn(said, "site");
      if (checked !== null && !checked.ok) {
        return c.redirect(noted("/messages/friends", wrong), 303);
      }
      const tie = await tieOf(kit.db, me, to);
      if (tie.state === "none") {
        await kit.db.sql`
          insert into messages_requests (id, asker_id, target_id, note)
          values (${newId()}, ${me}, ${to}, ${checked?.text ?? ""})
        `;
        const mine = (await nameOf(kit.db, me)) ?? "";
        await notifyPerson(
          kit.db,
          to,
          `${mine} has send a Friend Request`,
          "/messages/requests",
          "friend-request",
        );
      }
      const done = `Connection request was successfully sent to ${name}.`;
      return c.redirect(noted("/messages/friends", done), 303);
    });

    // Accept: the two become friends, and the request is marked accepted.
    router.post("/accept", async (c) => {
      const actor = await actorOf(kit.db, c);
      const me = actor.personId;
      if (me === null || !allowed(actor, "messages.befriend")) return signIn(c);
      const id = text(await c.req.parseBody(), "request");
      const back = cameFrom(c) || "/messages/friends";
      const rows = isId(id)
        ? await kit.db.sql<{ asker_id: string }[]>`
            select asker_id from messages_requests
            where id = ${id} and target_id = ${me} and status = 'pending'
          `
        : [];
      const asker = rows[0]?.asker_id;
      if (asker === undefined) {
        return c.redirect(noted(back, "We could not process your request, please try again."), 303);
      }
      const name = (await nameOf(kit.db, asker)) ?? "";
      if (await areFriends(kit.db, me, asker)) {
        return c.redirect(noted(back, `You are already connected with ${name}.`), 303);
      }
      await kit.db.sql`
        insert into messages_friends (person_id, friend_id) values (${me}, ${asker})
        on conflict (person_id, friend_id) do nothing
      `;
      await kit.db.sql`update messages_requests set status = 'accepted' where id = ${id}`;
      const by = { personId: me, throughAssistant: false };
      await kit.events.emit("messages.befriended", by, null, { with: asker });
      return c.redirect(noted(back, `You are now connected with ${name}.`), 303);
    });

    // Delete, on a friend request.
    router.post("/reject", async (c) => {
      const actor = await actorOf(kit.db, c);
      const me = actor.personId;
      if (me === null || !allowed(actor, "messages.befriend")) return signIn(c);
      const id = text(await c.req.parseBody(), "request");
      if (isId(id)) {
        await kit.db.sql`
          update messages_requests set status = 'rejected'
          where id = ${id} and target_id = ${me} and status = 'pending'
        `;
      }
      const done = "Connection request has been rejected.";
      return c.redirect(noted("/connection_requests", done), 303);
    });

    // The old Search results page (profile/search_results, at /search_results): everyone but
    // the signed-in person whose name has the words in it, 12 cards, as Find a friend sends.
    router.get("/search-results", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null || !allowed(actor, "messages.befriend")) return signIn(c);
      const words = (c.req.query("q[first_name_or_last_name_cont]") ?? "").trim().slice(0, 100);
      const found = words === "" ? await everyone(kit.db) : await peopleMatching(kit.db, words);
      const people = found.filter((p) => p.personId !== actor.personId);
      const page = pageOf(c);
      const shown = people.slice((page - 1) * PER_PAGE, page * PER_PAGE);
      const body = (
        <div class="chat-page">
          <h1 class="center">
            <b>Search results</b>
          </h1>
          <div class="friend-grid">
            {await Promise.all(shown.map((p) => friendCard(kit.db, actor.personId, p, true)))}
          </div>
        </div>
      );
      return screen(c, kit, "Search results", body, { bare: true });
    });

    // The old Your Connections page (profile/my_connections, at /connections): a search box,
    // then everyone on the site in a shuffled order, 12 a page. Its search box sent a form the
    // old site had no address for, so it lands on Not Found here too.
    router.get("/connections", async (c) => {
      const actor = await actorOf(kit.db, c);
      const people = (await everyone(kit.db))
        .map((p) => ({ p, k: Math.random() }))
        .sort((a, b) => a.k - b.k)
        .map((x) => x.p);
      const page = pageOf(c);
      const pages = Math.max(1, Math.ceil(people.length / PER_PAGE));
      const shown = people.slice((page - 1) * PER_PAGE, page * PER_PAGE);
      const body = (
        <div class="chat-page">
          <h3 class="center">Your Connections</h3>
          <form class="friend-search" method="post" action="/search_results">
            <input
              name="first_name"
              type="text"
              value=""
              placeholder="Search"
              aria-label="Search"
            />
            <button class="button button-grey" type="submit">
              GO
            </button>
          </form>
          <div class="friend-grid">
            {await Promise.all(shown.map((p) => friendCard(kit.db, actor.personId, p)))}
          </div>
          <Pages page={page} pages={pages} link={(n) => `/connections?page=${n}`} near={4} />
        </div>
      );
      return screen(c, kit, "Your Connections", body, { bare: true });
    });

    // The old Connection Requests page (connection_requests/index, at /connection_requests):
    // the requests waiting for the signed-in person, each a small picture, the asker's name
    // and Accept and Delete.
    router.get("/connection-requests", async (c) => {
      const actor = await actorOf(kit.db, c);
      const me = actor.personId;
      if (me === null || !allowed(actor, "messages.befriend")) return signIn(c);
      const asks = await kit.db.sql<{ id: string; asker_id: string }[]>`
        select id, asker_id from messages_requests
        where target_id = ${me} and status = 'pending'
        order by at, id
      `;
      const note = c.req.query("note");
      const items: Child[] = [];
      for (const r of asks) {
        items.push(
          <li>
            <span class="ask-face">
              <PersonPicture personId={r.asker_id} />
            </span>
            <span class="ask-name">
              <a href={`/feed?uuid=${r.asker_id}`}>{(await nameOf(kit.db, r.asker_id)) ?? ""}</a>
            </span>
            <span class="ask-buttons">
              <PostButton
                action="/messages/accept"
                fields={{ request: r.id }}
                cls="as-link"
                label="Accept"
              />
              <PostButton
                action="/messages/reject"
                fields={{ request: r.id }}
                cls="as-link ask-delete"
                label="Delete"
              />
            </span>
          </li>,
        );
      }
      const body = (
        <div class="chat-page">
          {note === undefined ? null : <p class="notice">{note.slice(0, 300)}</p>}
          <div class="card ask-card">
            <h6 class="title">Connection Requests</h6>
            <ul class="ask-list">{items}</ul>
          </div>
        </div>
      );
      return screen(c, kit, "Connection Requests", body, { bare: true });
    });

    // The old Find a friend page (home/chat, at /chat): one search box that opens Search
    // results.
    router.get("/find-friend", (c) => {
      const body = (
        <div class="chat-page">
          <h2 class="center">
            <b>Find a friend</b>
          </h2>
          <form class="friend-search" method="get" action="/search_results">
            <input
              name="q[first_name_or_last_name_cont]"
              type="text"
              placeholder="Search"
              aria-label="Search"
            />
            <button class="button button-grey big" type="submit">
              Go
            </button>
          </form>
        </div>
      );
      return screen(c, kit, "Find a friend", body, { bare: true });
    });

    // Unfriend: back to their Wall, or with redirect=current, to the person's own.
    router.post("/unfriend", async (c) => {
      const actor = await actorOf(kit.db, c);
      const me = actor.personId;
      if (me === null || !allowed(actor, "messages.befriend")) return signIn(c);
      const form = await c.req.parseBody();
      const them = text(form, "uuid");
      const name = await named(them);
      if (name === null) return c.notFound();
      let note = `You are not friends with ${name}, you can not unfriend this user`;
      if (await areFriends(kit.db, me, them)) {
        await kit.db.sql`
          delete from messages_friends
          where (person_id = ${me} and friend_id = ${them}) or (person_id = ${them} and friend_id = ${me})
        `;
        note = `You and ${name} are no longer friends`;
      }
      const to = text(form, "redirect") === "current" ? me : them;
      return c.redirect(noted(wallOf(to), note), 303);
    });

    // Block and Unblock, back to that person's Wall.
    router.post("/block", async (c) => {
      const actor = await actorOf(kit.db, c);
      const me = actor.personId;
      if (me === null || !allowed(actor, "messages.befriend")) return signIn(c);
      const them = text(await c.req.parseBody(), "uuid");
      if ((await named(them)) === null || them === me) return c.notFound();
      await kit.db.sql`
        insert into messages_blocks (person_id, blocked_id) values (${me}, ${them})
        on conflict (person_id, blocked_id) do nothing
      `;
      return c.redirect(noted(wallOf(them), "User blocked successfully."), 303);
    });

    router.post("/unblock", async (c) => {
      const actor = await actorOf(kit.db, c);
      const me = actor.personId;
      if (me === null || !allowed(actor, "messages.befriend")) return signIn(c);
      const them = text(await c.req.parseBody(), "uuid");
      if ((await named(them)) === null) return c.notFound();
      await kit.db
        .sql`delete from messages_blocks where person_id = ${me} and blocked_id = ${them}`;
      return c.redirect(noted(wallOf(them), "User unblocked successfully."), 303);
    });
  },
};

// A connection (two people who are friends) as the admin Connections list (the old
// dashboards/connection) shows it. The ID is the two people's IDs joined by a dash.
export type AdminConnection = { id: string; personId: string; friendId: string; at: Date };

// Every connection, newest first (or just one by its ID). At most 100000.
export async function adminConnections(
  db: Database,
  id: string | null = null,
): Promise<AdminConnection[]> {
  const at = id === null ? -1 : id.lastIndexOf("-");
  if (id !== null && at < 0) return [];
  const one =
    id === null
      ? db.sql``
      : db.sql`where person_id = ${id.slice(0, at)} and friend_id = ${id.slice(at + 1)}`;
  const rows = await db.sql<{ person_id: string; friend_id: string; at: Date }[]>`
    select person_id, friend_id, at from messages_friends ${one}
    order by at desc, person_id, friend_id limit 100000
  `;
  return rows.map((r) => ({
    id: `${r.person_id}-${r.friend_id}`,
    personId: r.person_id,
    friendId: r.friend_id,
    at: r.at,
  }));
}

// The admin Destroy on a connection: the two are no longer friends.
export async function adminDropConnection(db: Database, id: string): Promise<boolean> {
  const at = id.lastIndexOf("-");
  if (at < 0) return false;
  const rows = await db.sql<{ person_id: string }[]>`
    delete from messages_friends
    where person_id = ${id.slice(0, at)} and friend_id = ${id.slice(at + 1)}
    returning person_id
  `;
  return rows.length > 0;
}
