// Room 11: Tokens. Notes, Questions and Debates people pin to a post, or to a few words of it.
// A question collects answers and a debate collects arguments for, against or neither;
// people vote each one up or down, once.
import type { Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { isId, newId } from "../../core/ids/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { BlockedWord, Button, Hidden, TextArea } from "../../theme/offers.tsx";
import { nameOf, screen } from "../accounts/offers.tsx";
import { notifyPerson } from "../notifications/offers.tsx";
import { openPost, postAddress } from "../posts/offers.tsx";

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
  quote: string;
  body: string;
  at: Date;
};

type Row = {
  id: string;
  post_id: string;
  person_id: string;
  kind: string;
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
    quote: r.quote,
    body: r.body,
    at: r.at,
  };
}

// Every token on a post, oldest first.
export async function tokensOf(db: Database, postId: string): Promise<Token[]> {
  const rows = await db.sql<Row[]>`
    select id, post_id, person_id, kind, quote, body, at from tokens_tokens
    where post_id = ${postId} and deleted_at is null order by at
  `;
  return rows.map(fromRow);
}

async function tokenById(db: Database, id: string): Promise<Token | null> {
  if (!isId(id)) return null;
  const rows = await db.sql<Row[]>`
    select id, post_id, person_id, kind, quote, body, at from tokens_tokens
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
  score: number;
  myVote: boolean | null;
};

async function repliesOf(db: Database, tokenId: string, me: string | null): Promise<Reply[]> {
  const rows = await db.sql<
    {
      id: string;
      person_id: string;
      side: string;
      body: string;
      score: string;
      mine: boolean | null;
    }[]
  >`
    select r.id, r.person_id, r.side, r.body,
      coalesce(sum(case when v.up then 1 when v.up = false then -1 else 0 end), 0)::text as score,
      (select up from tokens_votes m where m.reply_id = r.id and m.person_id = ${me ?? ""}) as mine
    from tokens_replies r left join tokens_votes v on v.reply_id = r.id
    where r.token_id = ${tokenId} group by r.id order by r.at
  `;
  return rows
    .map((r) => ({
      id: r.id,
      personId: r.person_id,
      side: r.side,
      body: r.body,
      score: Number(r.score),
      myVote: r.mine,
    }))
    .sort((a, b) => b.score - a.score);
}

const SIDES: { side: string; title: string; add: string }[] = [
  { side: "for", title: "For", add: "Argument For" },
  { side: "neutral", title: "Other", add: "Argument Neutral" },
  { side: "against", title: "Against", add: "Argument Against" },
];

export const room: Room = {
  key: "tokens",
  mount(router, kit) {
    // Writes or changes the words of a token, by the person who placed it.
    router.post("/:id/write", async (c) => {
      const actor = await actorOf(kit.db, c);
      const token = await tokenById(kit.db, c.req.param("id"));
      if (token === null) return c.notFound();
      if (!allowed(actor, "tokens.edit-own", { ownerId: token.personId, members: [] }))
        return c.redirect(`/tokens/${token.id}`, 303);
      if ((await openPost(kit.db, actor, token.postId, true)) === null) return c.notFound();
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

    router.get("/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      const token = await tokenById(kit.db, c.req.param("id"));
      if (token === null) return c.notFound();
      const post = await openPost(kit.db, actor, token.postId, false);
      if (post === null) return c.notFound();
      const replies = await repliesOf(kit.db, token.id, actor.personId);
      const names = new Map<string, string>();
      for (const id of new Set([token.personId, ...replies.map((r) => r.personId)])) {
        names.set(id, (await nameOf(kit.db, id)) ?? "someone");
      }
      const canWrite = actor.personId !== null && allowed(actor, "tokens.write");
      const canVote = actor.personId !== null && allowed(actor, "tokens.vote");
      const blocked = c.req.query("blocked");
      const list = (side: string) => (
        <ul class="entries">
          {replies
            .filter((r) => r.side === side)
            .map((r) => (
              <li class="entry">
                <div class="row">
                  <span class="points">{r.score}</span>
                  {canVote ? (
                    r.myVote === null ? (
                      <>
                        <form method="post" action={`/tokens/vote/${r.id}`}>
                          <Hidden name="up" value="yes" />
                          <Button label="Vote up" kind="plain" />
                        </form>
                        <form method="post" action={`/tokens/vote/${r.id}`}>
                          <Hidden name="up" value="no" />
                          <Button label="Vote down" kind="plain" />
                        </form>
                      </>
                    ) : (
                      <span class="meta">You voted {r.myVote ? "up" : "down"}</span>
                    )
                  ) : null}
                  <span class="meta">{names.get(r.personId)}</span>
                </div>
                <p>{r.body}</p>
              </li>
            ))}
        </ul>
      );
      const addForm = (side: string, label: string) =>
        canWrite ? (
          <form method="post" action={`/tokens/${token.id}/reply`}>
            <Hidden name="side" value={side} />
            <TextArea label={label} name="body" />
            <Button label="Add" />
          </form>
        ) : null;
      const body = (
        <article class="card">
          <div class="toolbar">
            <a class="button button-main small" href={`/posts/${post.number}`}>
              Back
            </a>
          </div>
          <h1 class="center">
            <b>{TOKEN_NAMES[token.kind]}</b>
          </h1>
          <p class="meta">
            On <a href={`/posts/${post.number}`}>{post.title}</a>, by {names.get(token.personId)}
          </p>
          {blocked === undefined ? null : <BlockedWord word={blocked} feedback="/survey" />}
          {token.body === "" && actor.personId !== token.personId ? (
            <p class="notice warning">This token has no words yet.</p>
          ) : null}
          {actor.personId === token.personId ? (
            <form method="post" action={`/tokens/${token.id}/write`}>
              <TextArea
                label={`Your ${TOKEN_NAMES[token.kind].toLowerCase()}`}
                name="body"
                value={token.body}
              />
              <Button label={token.body === "" ? "Create" : "Update"} />
            </form>
          ) : (
            <div class="card-inner">{token.body}</div>
          )}
          {token.kind === "question" ? (
            <section class="panel">
              <h2>Answers</h2>
              {list("answer")}
              {addForm("answer", "Add Answer")}
            </section>
          ) : null}
          {token.kind === "debate" ? (
            <div class="debate">
              {SIDES.map((s) => (
                <section class="panel">
                  <h2>{s.title}</h2>
                  {list(s.side)}
                  {addForm(s.side, s.add)}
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
      );
      return screen(c, kit, TOKEN_NAMES[token.kind], body, { bare: true });
    });

    router.post("/:id/reply", async (c) => {
      const actor = await actorOf(kit.db, c);
      const token = await tokenById(kit.db, c.req.param("id"));
      if (token === null) return c.notFound();
      if ((await openPost(kit.db, actor, token.postId, true)) === null) return c.notFound();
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
        await notifyPerson(kit.db, token.personId, `${who} ${what}`, `/tokens/${token.id}`);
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
      if (token === null || (await openPost(kit.db, actor, token.postId, true)) === null)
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
      return c.redirect(await postAddress(kit.db, token.postId), 303);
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
): Promise<string> {
  const id = newId();
  await db.sql`
    insert into tokens_tokens (id, post_id, person_id, kind, body)
    values (${id}, ${postId}, ${personId}, ${kind}, '')
  `;
  return id;
}
