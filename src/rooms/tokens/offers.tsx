// Room 11: Tokens. Notes, Questions and Debates people pin to a post, or to a few words of it.
// A question collects answers and a debate collects arguments for, against or neither;
// people vote each one up or down, once.
import type { Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { isId, makeRef, newId } from "../../core/ids/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { BlockedWord, Button, Field, Hidden, Select, TextArea } from "../../theme/offers.tsx";
import { nameOf, screen } from "../accounts/offers.tsx";
import { notifyPerson } from "../notifications/offers.tsx";
import { openPost } from "../posts/offers.tsx";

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

const KIND_CHOICES = TOKEN_KINDS.map((k) => ({ value: k, label: TOKEN_NAMES[k] }));

// The Note, Question and Debate bar above a post's text, with the tokens already on it.
export function TokenBar(props: { postId: string; tokens: Token[]; canWrite: boolean }) {
  return (
    <div class="token-bar">
      <div class="row">
        {TOKEN_KINDS.map((k) => {
          const n = props.tokens.filter((t) => t.kind === k).length;
          return (
            <span class={`token-count token-${k}`}>
              {TOKEN_NAMES[k]}s: {n}
            </span>
          );
        })}
      </div>
      {props.tokens.length === 0 ? null : (
        <ul class="token-list">
          {props.tokens.map((t) => (
            <li>
              <a class={`token-chip token-${t.kind}`} href={`/tokens/${t.id}`}>
                {TOKEN_NAMES[t.kind]}
              </a>{" "}
              {t.quote === "" ? "" : `"${t.quote}": `}
              {t.body.length > 120 ? `${t.body.slice(0, 120)}...` : t.body}
            </li>
          ))}
        </ul>
      )}
      {props.canWrite ? (
        <div class="row token-buttons">
          <a class="button button-plain" href={`/tokens/on/${props.postId}?kind=note`}>N</a>
          <a class="button button-plain" href={`/tokens/on/${props.postId}?kind=question`}>?</a>
          <a class="button button-plain" href={`/tokens/on/${props.postId}?kind=debate`}>D</a>
        </div>
      ) : null}
    </div>
  );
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
    router.post("/on/:postId", async (c) => {
      const actor = await actorOf(kit.db, c);
      const post = await openPost(kit.db, actor, c.req.param("postId"), true);
      if (post === null) return c.notFound();
      if (actor.personId === null || !allowed(actor, "tokens.write"))
        return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody();
      const kind = typeof form["kind"] === "string" ? form["kind"] : "";
      if (!(TOKEN_KINDS as readonly string[]).includes(kind))
        return c.redirect(`/posts/${post.id}`, 303);
      const body = await kit.doorIn.takeIn(
        typeof form["body"] === "string" ? form["body"] : "",
        "site",
      );
      const rawQuote = typeof form["quote"] === "string" ? form["quote"].trim() : "";
      const quote =
        rawQuote === ""
          ? { ok: true as const, text: "" }
          : await kit.doorIn.takeIn(rawQuote, "site");
      if (!body.ok || !quote.ok) {
        const word =
          !body.ok && body.why === "banned-word" ? body.word : !quote.ok ? quote.word : undefined;
        if (word !== undefined)
          return c.redirect(`/posts/${post.id}?blocked=${encodeURIComponent(word)}#tokens`, 303);
        return c.redirect(`/posts/${post.id}#tokens`, 303);
      }
      const id = newId();
      await kit.db.sql`
        insert into tokens_tokens (id, post_id, person_id, kind, quote, body)
        values (${id}, ${post.id}, ${actor.personId}, ${kind}, ${quote.text.slice(0, 300)}, ${body.text})
      `;
      await kit.events.emit(
        "tokens.added",
        { personId: actor.personId, throughAssistant: false },
        makeRef(post.home, post.id),
        { title: post.title, link: `/tokens/${id}` },
      );
      return c.redirect(`/tokens/${id}`, 303);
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
        <article>
          <p>
            <a class="button button-main" href={`/posts/${post.id}`}>
              Back
            </a>
          </p>
          <h1>{TOKEN_NAMES[token.kind]}</h1>
          <p class="meta">
            On <a href={`/posts/${post.id}`}>{post.title}</a>, by {names.get(token.personId)}
          </p>
          {blocked === undefined ? null : <BlockedWord word={blocked} feedback="/survey" />}
          {token.quote === "" ? null : <blockquote>{token.quote}</blockquote>}
          <p>{token.body}</p>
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
      return screen(c, kit, TOKEN_NAMES[token.kind], body);
    });

    router.get("/on/:postId", async (c) => {
      const actor = await actorOf(kit.db, c);
      const postId = c.req.param("postId");
      const post = await openPost(kit.db, actor, postId, true);
      if (post === null) return c.notFound();
      if (actor.personId === null || !allowed(actor, "tokens.write"))
        return c.redirect("/accounts/sign-in", 303);
      const kind = c.req.query("kind") ?? "";
      const value = (TOKEN_KINDS as readonly string[]).includes(kind) ? (kind as TokenKind) : "note";
      const body = (
        <article>
          <p>
            <a class="button button-plain" href={`/posts/${postId}`}>Back</a>
          </p>
          <h1>Add a {TOKEN_NAMES[value]}</h1>
          <form method="post" action={`/tokens/on/${postId}`}>
            <Select label="Kind" name="kind" choices={KIND_CHOICES} value={value} />
            <Field
              label="Words from the post it is about (copy them in, or leave empty)"
              name="quote"
            />
            <TextArea label="Your note, question or debate topic" name="body" />
            <Button label="Add token" />
          </form>
        </article>
      );
      return screen(c, kit, `Add ${TOKEN_NAMES[value]}`, body);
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
      return c.redirect(`/posts/${token.postId}`, 303);
    });
  },
};
