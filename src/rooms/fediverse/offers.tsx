// Room 15: Fediverse. The old site's Follow from another site page (remote_follows/new, at
// /fediverse): a card with a box for someone's address on another server (user@domain), Send
// Follow Request and Go Back, then the people followed there, each Active or Pending.
// Also the old Fediverse Feed (home/fediverse_feed, at /fediverse/feed): posts from the people
// followed on other servers, newest first, with a search box, ten to a page.
import type { Room } from "../../core/room-kit/offers.ts";
import { FEED_PAGE } from "../../core/federation/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { fediverseName, screen } from "../accounts/offers.tsx";
import { ago } from "../sections/offers.tsx";

// A date as the old feed wrote it: 05-12-2026.
function dayMonthYear(d: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(d.getUTCDate())}-${two(d.getUTCMonth() + 1)}-${d.getUTCFullYear()}`;
}

function text(form: Record<string, unknown>, key: string): string {
  const v = form[key];
  return typeof v === "string" ? v : "";
}

export const room: Room = {
  key: "fediverse",
  mount(router, kit) {
    // The signed-in person's fediverse account name, or null for a visitor (sent to Log in, as
    // the old site did).
    const me = async (c: Parameters<typeof actorOf>[1]): Promise<string | null> => {
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null || !allowed(actor, "fediverse.follow")) return null;
      return fediverseName(kit.db, actor.personId);
    };

    router.get("/", async (c) => {
      const name = await me(c);
      if (name === null) return c.redirect("/accounts/sign-in", 303);
      const follows = await kit.fediverse.following(name);
      const note = c.req.query("note");
      const body = (
        <div class="follow-page">
          {note === undefined ? null : (
            <p class="notice warning" role="alert">
              {note.slice(0, 300)}
            </p>
          )}
          <div class="card split">
            <div class="split-head">
              <h2>Follow Someone from Another Server</h2>
            </div>
            <p class="meta fedi-address">
              Your Fediverse address is <strong>{kit.fediverse.handle(name)}</strong>. People on
              other servers can follow it to see your public posts. To follow everything on this
              site at once, follow <strong>{kit.fediverse.handle(kit.fediverse.site)}</strong>.
            </p>
            <div class="split-body">
              <form method="post" action="/fediverse">
                <div class="field">
                  <label for="field-account">Enter their Fediverse address</label>
                  <input
                    id="field-account"
                    name="account"
                    type="text"
                    placeholder="username@domain.com"
                    required
                  />
                  <small class="meta">
                    This should be the full address of the person you want to follow (similar to an
                    email address).
                  </small>
                </div>
                <div class="split-buttons">
                  <button class="button button-main" type="submit">
                    Send Follow Request
                  </button>{" "}
                  <a class="button button-plain" href="/posts">
                    Go Back
                  </a>
                </div>
              </form>
            </div>
          </div>
          {follows.length === 0 ? null : (
            <div class="card split">
              <div class="split-head">
                <h3>People You Follow on Other Servers</h3>
              </div>
              <div class="split-body">
                <ul class="follow-list">
                  {follows.map((f) => (
                    <li>
                      {f.actorUrl}
                      {f.status === "accepted" ? (
                        <span class="pill pill-active">Active</span>
                      ) : (
                        <span class="pill pill-pending">Pending</span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      );
      return screen(c, kit, "Fediverse", body, { bare: true });
    });

    router.get("/feed", async (c) => {
      const name = await me(c);
      if (name === null) return c.redirect("/accounts/sign-in", 303);
      const search = (c.req.query("search") ?? "").trim().slice(0, 200);
      const page = Math.max(1, Math.min(10000, Number(c.req.query("page")) || 1));
      const { posts, total } = await kit.fediverse.feed(name, search, page);
      const pages = Math.max(1, Math.ceil(total / FEED_PAGE));
      const link = (n: number) => {
        const q = new URLSearchParams();
        if (search !== "") q.set("search", search);
        if (n > 1) q.set("page", String(n));
        const t = q.toString();
        return t === "" ? "/fediverse/feed" : `/fediverse/feed?${t}`;
      };
      const tagLink = (tag: string) => `/fediverse/feed?search=${encodeURIComponent(`#${tag}`)}`;
      const title = search === "" ? "Fediverse Feed" : `Following Search: ${search}`;
      const empty =
        search === ""
          ? "No posts from the Fediverse yet. Follow some accounts on other platforms to see their content here!"
          : "No posts match your search criteria. Try a different search term or hashtag.";
      const body = (
        <div class="fedi-feed">
          <h1 class="center">{title}</h1>
          <p class="center">Posts from the Fediverse (ActivityPub network)</p>
          <form class="fedi-search" method="get" action="/fediverse/feed">
            <div class="fedi-search-row">
              <input
                name="search"
                type="text"
                value={search}
                placeholder="Search by hashtag (#tag) or keyword or username (@user)"
                aria-label="Search"
              />
              <button class="button button-main" type="submit">
                Search
              </button>
            </div>
            <small class="meta">Example searches: #technology, climate change, @username</small>
          </form>
          {search === "" ? null : (
            <div class="fedi-results">
              <span>
                <strong>Search results for: {search}</strong>{" "}
                <span class="meta">{total === 0 ? "(No results)" : `(${total} results)`}</span>
              </span>
              <a class="button button-plain small" href="/fediverse/feed">
                Clear Search
              </a>
            </div>
          )}
          {posts.length === 0 ? (
            <p class="notice center">{empty}</p>
          ) : (
            posts.map((p) => (
              <div class="card fedi-post">
                <h5>
                  <a href={p.url} target="_blank" rel="noopener noreferrer">
                    Subject: Post from Fediverse
                  </a>
                </h5>
                <div class="meta">
                  Author: <strong>@{p.author}</strong>
                  <br />
                  {dayMonthYear(p.published)}
                </div>
                <hr />
                <div class="post-text" dangerouslySetInnerHTML={{ __html: p.content }} />
                {p.hashtags.length === 0 ? null : (
                  <p class="fedi-tags">
                    {p.hashtags.map((t) => (
                      <a class="pill fedi-tag" href={tagLink(t)}>
                        #{t}
                      </a>
                    ))}
                  </p>
                )}
              </div>
            ))
          )}
          {pages <= 1 ? null : (
            <p class="center fedi-pages">
              {page > 1 ? <a href={link(1)}>First</a> : null}
              {page > 1 ? <a href={link(page - 1)}>Prev</a> : null}
              {Array.from({ length: pages }, (_x, i) => i + 1)
                .filter((n) => Math.abs(n - page) <= 4)
                .map((n) => (n === page ? <strong>{n}</strong> : <a href={link(n)}>{n}</a>))}
              {page < pages ? <a href={link(page + 1)}>Next</a> : null}
              {page < pages ? <a href={link(pages)}>Last</a> : null}
            </p>
          )}
        </div>
      );
      return screen(c, kit, "Fediverse Feed", body);
    });

    // The old Fediverse Inbox (federated_posts/index, at /federated_inbox): posts from the people
    // followed on other servers, newest first, then beside them Recent Notifications (this copy
    // keeps none of the old "shared a new post" kind, so it says there are none) and Quick
    // Actions with Follow Someone New.
    router.get("/inbox", async (c) => {
      const name = await me(c);
      if (name === null) return c.redirect("/accounts/sign-in", 303);
      const page = Math.max(1, Math.min(10000, Number(c.req.query("page")) || 1));
      const { posts, total } = await kit.fediverse.feed(name, "", page);
      const pages = Math.max(1, Math.ceil(total / FEED_PAGE));
      const link = (n: number) => (n > 1 ? `/federated_inbox?page=${n}` : "/federated_inbox");
      const body = (
        <div class="fedi-inbox">
          <div class="fedi-inbox-main">
            <div class="card">
              <h1 class="fedi-inbox-title">Fediverse Inbox</h1>
              <p class="meta fedi-inbox-intro">Posts from people you follow across the Fediverse</p>
              {posts.length === 0 ? (
                <div class="center fedi-inbox-none">
                  <p class="meta">
                    No federated posts yet. Follow some users on the Fediverse to see their posts
                    here!
                  </p>
                </div>
              ) : (
                posts.map((p) => (
                  <div class="fedi-inbox-post">
                    <span class="fedi-face">?</span>
                    <div class="fedi-inbox-body">
                      <div>
                        <b>{p.author}</b> <small class="meta">&bull;</small>{" "}
                        <small class="meta">{ago(p.published)}</small>
                      </div>
                      <div class="post-text" dangerouslySetInnerHTML={{ __html: p.content }} />
                      <a href={p.url} target="_blank" rel="noopener noreferrer">
                        <small>View original post</small>
                      </a>
                    </div>
                  </div>
                ))
              )}
              {pages <= 1 ? null : (
                <p class="center fedi-pages">
                  {page > 1 ? <a href={link(page - 1)}>Prev</a> : null}
                  {page < pages ? <a href={link(page + 1)}>Next</a> : null}
                </p>
              )}
            </div>
          </div>
          <div class="fedi-inbox-side">
            <div class="card">
              <h2 class="fedi-inbox-head">Recent Notifications</h2>
              <p class="meta">
                <small>No new notifications</small>
              </p>
            </div>
            <div class="card">
              <h2 class="fedi-inbox-head">Quick Actions</h2>
              <a class="button button-main full" href="/fediverse">
                Follow Someone New
              </a>
            </div>
          </div>
        </div>
      );
      return screen(c, kit, "Fediverse Inbox", body, { bare: true });
    });

    router.post("/", async (c) => {
      const name = await me(c);
      if (name === null) return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody();
      const result = await kit.fediverse.follow(name, text(form, "account").slice(0, 300));
      if (!result.ok)
        return c.redirect(`/fediverse?note=${encodeURIComponent(result.problem)}`, 303);
      const said = `Follow request sent to @${result.account}`;
      return c.redirect(`/posts?note=${encodeURIComponent(said)}`, 303);
    });
  },
};
