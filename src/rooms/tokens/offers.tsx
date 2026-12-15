// Room 11: Tokens. Notes, Questions and Debates people pin to a post, or to a few words of it.
// A question collects answers and a debate collects arguments for, against or neither;
// people vote each one up or down, once. Anyone signed in can add one to a post people write
// or to a time bank gig with the Tokens row under it.
import type { Context } from "hono";
import type { Child } from "hono/jsx";
import type { Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { isId, newId, oldSiteId } from "../../core/ids/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { BlockedWord, Button, Hidden, Icon, TextArea } from "../../theme/offers.tsx";
import { nameOf, screen } from "../accounts/offers.tsx";
import { notifyPerson } from "../notifications/offers.tsx";
import { openPost, postLines, postAddress } from "../posts/offers.tsx";
import { personScreen } from "../messages/offers.tsx";
import { gigHolder } from "../bartering/offers.tsx";

export const TOKEN_KINDS = ["note", "question", "debate"] as const;
export type TokenKind = (typeof TOKEN_KINDS)[number];

export const TOKEN_NAMES: Record<TokenKind, string> = {
  note: "Note",
  question: "Question",
  debate: "Debate",
};

export type Token = {
  id: string;
  postId: string;
  personId: string;
  kind: TokenKind;
  // What it sits on: a post, or a time bank gig (then postId is the gig's ID).
  itemKind: "post" | "gig";
  quote: string;
  body: string;
  at: Date;
};

type Row = {
  id: string;
  post_id: string;
  person_id: string;
  kind: string;
  item_kind: string;
  quote: string;
  body: string;
  at: Date;
};

function fromRow(r: Row): Token {
  return {
    id: r.id,
    postId: r.post_id,
    personId: r.person_id,
    kind: (TOKEN_KINDS as readonly string[]).includes(r.kind) ? (r.kind as TokenKind) : "note",
    itemKind: r.item_kind === "gig" ? "gig" : "post",
    quote: r.quote,
    body: r.body,
    at: r.at,
  };
}

// Every token on a post (or a gig), oldest first.
export async function tokensOf(db: Database, postId: string): Promise<Token[]> {
  const rows = await db.sql<Row[]>`
    select id, post_id, person_id, kind, item_kind, quote, body, at from tokens_tokens
    where post_id = ${postId} and deleted_at is null order by at
  `;
  return rows.map(fromRow);
}

async function tokenById(db: Database, id: string): Promise<Token | null> {
  if (!isId(id)) return null;
  const rows = await db.sql<Row[]>`
    select id, post_id, person_id, kind, item_kind, quote, body, at from tokens_tokens
    where id = ${id} and deleted_at is null
  `;
  const row = rows[0];
  return row === undefined ? null : fromRow(row);
}

type Reply = {
  id: string;
  personId: string;
  side: string;
  body: string;
  ups: number;
  downs: number;
  myVote: boolean | null;
};

// Replies to a token, most up votes first, as the old site listed them.
async function repliesOf(db: Database, tokenId: string, me: string | null): Promise<Reply[]> {
  const rows = await db.sql<
    {
      id: string;
      person_id: string;
      side: string;
      body: string;
      ups: number;
      downs: number;
      mine: boolean | null;
    }[]
  >`
    select r.id, r.person_id, r.side, r.body,
      count(*) filter (where v.up)::int as ups,
      count(*) filter (where v.up = false)::int as downs,
      (select up from tokens_votes m where m.reply_id = r.id and m.person_id = ${me ?? ""}) as mine
    from tokens_replies r left join tokens_votes v on v.reply_id = r.id
    where r.token_id = ${tokenId} group by r.id order by ups desc, r.at
  `;
  return rows.map((r) => ({
    id: r.id,
    personId: r.person_id,
    side: r.side,
    body: r.body,
    ups: r.ups,
    downs: r.downs,
    myVote: r.mine,
  }));
}

// The page a token sits on, if this person may see it; with forActivity, null as well when
// admins switched it off. Gigs are for signed-in people only, as their pages are.
async function holderOf(
  db: Database,
  actor: Awaited<ReturnType<typeof actorOf>>,
  token: { postId: string; itemKind: "post" | "gig" },
  forActivity: boolean,
): Promise<{ address: string } | null> {
  if (token.itemKind === "gig") {
    const gig = await gigHolder(db, token.postId);
    if (gig === null || actor.personId === null || (forActivity && gig.disabled)) return null;
    return { address: gig.address };
  }
  const post = await openPost(db, actor, token.postId, forActivity);
  return post === null ? null : { address: `/posts/${post.number}` };
}

const LETTERS: Record<TokenKind, string> = { note: "N", question: "?", debate: "D" };

// The Tokens row under a post people write, or a gig: the tokens not already placed in its
// text, and buttons to add a Note, a Question or a Debate. body is the text, to know which
// tokens already show inside it.
export async function tokenRow(
  db: Database,
  kind: "post" | "gig",
  itemId: string,
  body: string,
  signedIn: boolean,
): Promise<Child> {
  const loose = (await tokensOf(db, itemId)).filter(
    (t) => t.itemKind === kind && !body.includes(`[[token:${t.id}]]`),
  );
  if (!signedIn && loose.length === 0) return null;
  return (
    <div class="token-row">
      <strong>Tokens:</strong>
      {loose.map((t) => (
        <a class="token-icon" href={`/tokens/${t.id}`} title={`${TOKEN_NAMES[t.kind]} Token`}>
          <span class="letter">{LETTERS[t.kind]}</span>
        </a>
      ))}
      {signedIn
        ? TOKEN_KINDS.map((k) => (
            <form method="post" action={`/tokens/add/${kind}/${itemId}/${k}`}>
              <button
                class="button button-plain small"
                type="submit"
                title={`Add a ${TOKEN_NAMES[k]}`}
              >
                + {TOKEN_NAMES[k]}
              </button>
            </form>
          ))
        : null}
    </div>
  );
}

const SIDES: { side: string; title: string; add: string }[] = [
  { side: "for", title: "For", add: "Argument For" },
  { side: "neutral", title: "Other", add: "Argument Neutral" },
  { side: "against", title: "Against", add: "Argument Against" },
];

export const room: Room = {
  key: "tokens",
  mount(router, kit) {
    // Delete account: this room's share of what the person made goes.
    kit.events.on("accounts.deleted", async (event) => {
      const p = event.data["person"];
      if (typeof p !== "string") return;
      await kit.db.sql`delete from tokens_votes where person_id = ${p}`;
      await kit.db.sql`
        delete from tokens_votes
        where reply_id in (select id from tokens_replies where person_id = ${p})
      `;
      await kit.db.sql`delete from tokens_replies where person_id = ${p}`;
      await kit.db.sql`
        update tokens_tokens set quote = '', body = '', deleted_at = coalesce(deleted_at, now())
        where person_id = ${p}
      `;
    });

    // The old Debate, Question and Note Tokens pages (profile/debate_tokens and the others):
    // the posts where a person dropped that kind of token, each with when they first did.
    // Their old addresses are /debate_tokens, /question_tokens and /note_tokens.
    router.get("/dropped/:kind", (c) => {
      const kind = TOKEN_KINDS.find((k) => k === c.req.param("kind"));
      if (kind === undefined) return c.notFound();
      const title = `${TOKEN_NAMES[kind]} Tokens`;
      return personScreen(c, kit, title, `/${kind}_tokens`, async (p) => {
        const items = await kit.db.sql<{ post_id: string; at: Date }[]>`
          select post_id, min(at) as at from tokens_tokens
          where person_id = ${p.personId} and kind = ${kind} and deleted_at is null
          group by post_id order by min(at), post_id limit 1000
        `;
        return (
          <div id="about_location">
            <h4>{title}:</h4>
            {await postLines({
              db: kit.db,
              actor: p.actor,
              items: items.map((i) => ({ postId: i.post_id, at: i.at })),
              gap: " ",
              empty: "Not dropped any Token yet",
            })}
          </div>
        );
      });
    });

    // Writes or changes the words of a token, by the person who placed it.
    router.post("/:id/write", async (c) => {
      const actor = await actorOf(kit.db, c);
      const token = await tokenById(kit.db, c.req.param("id"));
      if (token === null) return c.notFound();
      if (!allowed(actor, "tokens.edit-own", { ownerId: token.personId, members: [] }))
        return c.redirect(`/tokens/${token.id}`, 303);
      if ((await holderOf(kit.db, actor, token, true)) === null) return c.notFound();
      const form = await c.req.parseBody();
      const checked = await kit.doorIn.takeIn(
        typeof form["body"] === "string" ? form["body"] : "",
        "site",
      );
      if (!checked.ok) {
        const to =
          checked.why === "banned-word"
            ? `/tokens/${token.id}?blocked=${encodeURIComponent(checked.word ?? "")}`
            : `/tokens/${token.id}`;
        return c.redirect(to, 303);
      }
      await kit.db.sql`update tokens_tokens set body = ${checked.text} where id = ${token.id}`;
      await kit.events.emit(
        "tokens.added",
        { personId: actor.personId, throughAssistant: false },
        null,
        { tokenId: token.id, postId: token.postId },
      );
      return c.redirect(`/tokens/${token.id}`, 303);
    });

    // The old token pages (post_tokens/note, debate and question), at their old addresses with
    // ?id= the old number (or this copy's ID). A token that is gone shows the old warning.
    router.get("/old/:kind", async (c) => {
      const kind = TOKEN_KINDS.find((k) => k === c.req.param("kind"));
      if (kind === undefined) return c.notFound();
      const id = (c.req.query("id") ?? "").trim().slice(0, 40);
      const token = await tokenById(kit.db, /^\d+$/.test(id) ? oldSiteId("token", id) : id);
      if (token !== null) return tokenPage(c, token);
      const gone = (
        <>
          {kind === "note" ? null : (
            <h1 class="center">
              <b>{TOKEN_NAMES[kind]}</b>
            </h1>
          )}
          <div class="alert-box warning center">
            Content not available, this token or owner of this token was deleted
          </div>
        </>
      );
      return screen(c, kit, TOKEN_NAMES[kind], gone, { bare: true });
    });

    router.get("/:id", async (c) => {
      const token = await tokenById(kit.db, c.req.param("id"));
      if (token === null) return c.notFound();
      return tokenPage(c, token);
    });

    const tokenPage = async (c: Context, token: Token) => {
      const actor = await actorOf(kit.db, c);
      const post = await holderOf(kit.db, actor, token, false);
      if (post === null) return c.notFound();
      const replies = await repliesOf(kit.db, token.id, actor.personId);
      const canWrite = actor.personId !== null && allowed(actor, "tokens.write");
      const canVote = actor.personId !== null && allowed(actor, "tokens.vote");
      const blocked = c.req.query("blocked");
      // One reply as the old site showed it: up votes, the up and down arrows, down votes,
      // then the words.
      const list = (side: string) =>
        replies
          .filter((r) => r.side === side)
          .map((r) => (
            <div class="token-reply">
              <div class="token-votes">
                <div>{r.ups}</div>
                {canVote && r.myVote === null ? (
                  <>
                    <form method="post" action={`/tokens/vote/${r.id}`}>
                      <Hidden name="up" value="yes" />
                      <button class="as-link" type="submit" title="Up vote">
                        <Icon name="arrow-circle-up" label="Up vote" />
                      </button>
                    </form>
                    <form method="post" action={`/tokens/vote/${r.id}`}>
                      <Hidden name="up" value="no" />
                      <button class="as-link" type="submit" title="Down vote">
                        <Icon name="arrow-circle-down" label="Down vote" />
                      </button>
                    </form>
                  </>
                ) : null}
                <div>{r.downs}</div>
              </div>
              <p class="token-reply-text">{r.body}</p>
            </div>
          ));
      // The Add button opens the box to write in, as the old site's Add did.
      const addForm = (side: string, label: string) =>
        canWrite ? (
          <details class="token-add">
            <summary class="button button-plain">
              <span class="when-closed">Add</span>
              <span class="when-open">Cancel</span>
            </summary>
            <form method="post" action={`/tokens/${token.id}/reply`}>
              <Hidden name="side" value={side} />
              <TextArea label={label} name="body" quiet />
              <Button label="Add" kind="plain" />
            </form>
          </details>
        ) : null;
      const words =
        actor.personId === token.personId ? (
          <form method="post" action={`/tokens/${token.id}/write`}>
            <TextArea
              label={`Your ${TOKEN_NAMES[token.kind].toLowerCase()}`}
              name="body"
              value={token.body}
            />
            <Button label={token.body === "" ? "Create" : "Update"} />
          </form>
        ) : (
          <p class="token-words">{token.body}</p>
        );
      const body = (
        <>
          <h1 class="center">
            <b>{TOKEN_NAMES[token.kind]}</b>
          </h1>
          <div class="toolbar">
            <a class="button button-main" href={post.address}>
              Back
            </a>
          </div>
          <article class="card token-card">
            {blocked === undefined ? null : <BlockedWord word={blocked} feedback="/survey" />}
            {token.kind === "note" ? words : <div class="token-question">{words}</div>}
            {token.kind === "question" ? (
              <section>
                <h3 class="center">Answers</h3>
                {replies.length === 0 ? (
                  <p class="center text-warning">No answers added yet</p>
                ) : (
                  list("answer")
                )}
                <div class="center">{addForm("answer", "Add Answer")}</div>
              </section>
            ) : null}
            {token.kind === "debate" ? (
              <div class="token-debate">
                {SIDES.map((s) => (
                  <section class="token-side">
                    <h3 class="center">{s.title}</h3>
                    {list(s.side)}
                    <div class="center">{addForm(s.side, s.add)}</div>
                  </section>
                ))}
              </div>
            ) : null}
            {actor.personId === token.personId &&
            allowed(actor, "tokens.edit-own", {
              ownerId: token.personId,
              members: [],
            }) ? (
              <form method="post" action={`/tokens/${token.id}/delete`}>
                <Button
                  label={`Delete this ${TOKEN_NAMES[token.kind].toLowerCase()}`}
                  kind="danger"
                />
              </form>
            ) : null}
          </article>
        </>
      );
      return screen(c, kit, TOKEN_NAMES[token.kind], body, { bare: true });
    };

    router.post("/:id/reply", async (c) => {
      const actor = await actorOf(kit.db, c);
      const token = await tokenById(kit.db, c.req.param("id"));
      if (token === null) return c.notFound();
      if ((await holderOf(kit.db, actor, token, true)) === null) return c.notFound();
      if (actor.personId === null || !allowed(actor, "tokens.write"))
        return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody();
      const side = typeof form["side"] === "string" ? form["side"] : "";
      const okSide =
        token.kind === "question"
          ? side === "answer"
          : token.kind === "debate" && side !== "answer";
      if (!okSide || !["answer", "for", "neutral", "against"].includes(side))
        return c.redirect(`/tokens/${token.id}`, 303);
      const checked = await kit.doorIn.takeIn(
        typeof form["body"] === "string" ? form["body"] : "",
        "site",
      );
      if (!checked.ok) {
        const to =
          checked.why === "banned-word"
            ? `/tokens/${token.id}?blocked=${encodeURIComponent(checked.word ?? "")}`
            : `/tokens/${token.id}`;
        return c.redirect(to, 303);
      }
      await kit.db.sql`
        insert into tokens_replies (id, token_id, person_id, side, body)
        values (${newId()}, ${token.id}, ${actor.personId}, ${side}, ${checked.text})
      `;
      if (token.personId !== actor.personId) {
        const who = (await nameOf(kit.db, actor.personId)) ?? "Someone";
        const what = token.kind === "question" ? "answered your question" : "argued in your debate";
        await notifyPerson(
          kit.db,
          token.personId,
          `${who} ${what}`,
          `/tokens/${token.id}`,
          "token-reply",
        );
      }
      return c.redirect(`/tokens/${token.id}`, 303);
    });

    router.post("/vote/:replyId", async (c) => {
      const actor = await actorOf(kit.db, c);
      const replyId = c.req.param("replyId");
      if (!isId(replyId)) return c.notFound();
      if (actor.personId === null || !allowed(actor, "tokens.vote"))
        return c.redirect("/accounts/sign-in", 303);
      const rows = await kit.db.sql<{ token_id: string }[]>`
        select token_id from tokens_replies where id = ${replyId}
      `;
      const tokenId = rows[0]?.token_id;
      if (tokenId === undefined) return c.notFound();
      const token = await tokenById(kit.db, tokenId);
      if (token === null || (await holderOf(kit.db, actor, token, true)) === null)
        return c.notFound();
      const form = await c.req.parseBody();
      await kit.db.sql`
        insert into tokens_votes (reply_id, person_id, up)
        values (${replyId}, ${actor.personId}, ${form["up"] === "yes"}) on conflict do nothing
      `;
      return c.redirect(`/tokens/${tokenId}`, 303);
    });

    router.post("/:id/delete", async (c) => {
      const actor = await actorOf(kit.db, c);
      const token = await tokenById(kit.db, c.req.param("id"));
      if (token === null) return c.notFound();
      if (!allowed(actor, "tokens.edit-own", { ownerId: token.personId, members: [] }))
        return c.redirect(`/tokens/${token.id}`, 303);
      await kit.db.sql`update tokens_tokens set deleted_at = now() where id = ${token.id}`;
      const back =
        token.itemKind === "gig"
          ? `/bartering/gigs/${token.postId}`
          : await postAddress(kit.db, token.postId);
      return c.redirect(back, 303);
    });

    // The Tokens row's buttons: an empty token on the post or gig, then its page to write it.
    router.post("/add/:holder/:id/:kind", async (c) => {
      const kind = TOKEN_KINDS.find((k) => k === c.req.param("kind"));
      const holder = c.req.param("holder");
      if (kind === undefined || (holder !== "post" && holder !== "gig")) return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null || !allowed(actor, "tokens.write"))
        return c.redirect("/accounts/sign-in", 303);
      const id = c.req.param("id");
      const place = { postId: id, itemKind: holder } as const;
      if (!isId(id) || (await holderOf(kit.db, actor, place, true)) === null) return c.notFound();
      return c.redirect(`/tokens/${await newToken(kit.db, id, actor.personId, kind, holder)}`, 303);
    });
  },
};

// Places a new, empty token on a post and gives back its ID. Used when someone presses
// N, ? or D while editing a post; they write its words on the token's own page next.
export async function newToken(
  db: Database,
  postId: string,
  personId: string,
  kind: TokenKind,
  itemKind: "post" | "gig" = "post",
): Promise<string> {
  const id = newId();
  await db.sql`
    insert into tokens_tokens (id, post_id, person_id, kind, item_kind, body)
    values (${id}, ${postId}, ${personId}, ${kind}, ${itemKind}, '')
  `;
  return id;
}

// One answer or debate argument, as the old admin TokenAnsDebate page showed it: the words,
// the token it answers, the person, the post, and its votes.
export type AdminReply = {
  id: string;
  tokenId: string;
  tokenKind: TokenKind;
  postId: string;
  personId: string;
  side: string;
  body: string;
  ups: number;
  downs: number;
  at: Date;
};

type AdminReplyRow = {
  id: string;
  token_id: string;
  kind: string;
  post_id: string;
  person_id: string;
  side: string;
  body: string;
  ups: number;
  downs: number;
  at: Date;
};

function adminReplyFromRow(r: AdminReplyRow): AdminReply {
  return {
    id: r.id,
    tokenId: r.token_id,
    tokenKind: (TOKEN_KINDS as readonly string[]).includes(r.kind) ? (r.kind as TokenKind) : "note",
    postId: r.post_id,
    personId: r.person_id,
    side: r.side,
    body: r.body,
    ups: r.ups,
    downs: r.downs,
    at: r.at,
  };
}

// Every answer and debate argument, newest first, for the admin list. The old admin page
// listed them 20 a page; the caller cuts the page it wants.
export async function allReplies(db: Database): Promise<AdminReply[]> {
  const rows = await db.sql<AdminReplyRow[]>`
    select r.id, r.token_id, t.kind, t.post_id, r.person_id, r.side, r.body,
      (select count(*)::int from tokens_votes v where v.reply_id = r.id and v.up = true) as ups,
      (select count(*)::int from tokens_votes v where v.reply_id = r.id and v.up = false) as downs,
      r.at
    from tokens_replies r join tokens_tokens t on t.id = r.token_id
    order by r.at desc, r.id
  `;
  return rows.map(adminReplyFromRow);
}

// One answer or debate argument by its ID, for the admin show and edit pages.
export async function replyById(db: Database, id: string): Promise<AdminReply | null> {
  if (!isId(id)) return null;
  const rows = await db.sql<AdminReplyRow[]>`
    select r.id, r.token_id, t.kind, t.post_id, r.person_id, r.side, r.body,
      (select count(*)::int from tokens_votes v where v.reply_id = r.id and v.up = true) as ups,
      (select count(*)::int from tokens_votes v where v.reply_id = r.id and v.up = false) as downs,
      r.at
    from tokens_replies r join tokens_tokens t on t.id = r.token_id
    where r.id = ${id}
  `;
  const row = rows[0];
  return row === undefined ? null : adminReplyFromRow(row);
}

// Changes the words of an answer or argument, as the old admin edit form did.
export async function writeReply(db: Database, id: string, body: string): Promise<void> {
  await db.sql`update tokens_replies set body = ${body} where id = ${id}`;
}

// Removes an answer or debate argument, as the old admin Destroy did.
export async function removeReply(db: Database, id: string): Promise<void> {
  await db.sql`delete from tokens_replies where id = ${id}`;
}

// Adds an answer or debate argument, as the old admin New form did. Gives back its ID, or
// null when the token it answers is not there.
export async function addReply(
  db: Database,
  tokenId: string,
  personId: string,
  side: string,
  body: string,
): Promise<string | null> {
  if ((await tokenById(db, tokenId)) === null) return null;
  const id = newId();
  await db.sql`
    insert into tokens_replies (id, token_id, person_id, side, body)
    values (${id}, ${tokenId}, ${personId}, ${side}, ${body})
  `;
  return id;
}

// A note, question or debate token as the admin Post Tokens list (the old dashboards/post_token)
// shows it, with how many answers or arguments it has.
export type AdminToken = {
  id: string;
  postId: string;
  personId: string;
  kind: string;
  body: string;
  replies: number;
  at: Date;
};

// Every token still there, newest first (or just one by its ID). At most 100000.
export async function adminTokens(db: Database, id: string | null = null): Promise<AdminToken[]> {
  if (id !== null && !isId(id)) return [];
  const one = id === null ? db.sql`` : db.sql`and t.id = ${id}`;
  const rows = await db.sql<
    {
      id: string;
      post_id: string;
      person_id: string;
      kind: string;
      body: string;
      replies: number;
      at: Date;
    }[]
  >`
    select t.id, t.post_id, t.person_id, t.kind, t.body, t.at,
      (select count(*)::int from tokens_replies r where r.token_id = t.id) as replies
    from tokens_tokens t where t.deleted_at is null ${one}
    order by t.at desc, t.id limit 100000
  `;
  return rows.map((r) => ({
    id: r.id,
    postId: r.post_id,
    personId: r.person_id,
    kind: r.kind,
    body: r.body,
    replies: r.replies,
    at: r.at,
  }));
}

// The admin Destroy on a token: it is taken off its post, as when its writer deletes it.
export async function adminDropToken(db: Database, id: string): Promise<boolean> {
  if (!isId(id)) return false;
  const rows = await db.sql<{ id: string }[]>`
    update tokens_tokens set deleted_at = now() where id = ${id} and deleted_at is null
    returning id
  `;
  return rows.length > 0;
}
