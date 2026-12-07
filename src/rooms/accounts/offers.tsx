// Room 1: Accounts. Sign up, sign in and sign out, and each person's public name.
// The name is also the fediverse handle, so it follows the same shape: a to z, 0 to 9, _.
import type { Context } from "hono";
import type { Child } from "hono/jsx";
import type { Kit, Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { visitorId, whoIs } from "../../core/auth/offers.ts";
import { actorOf, allowed, levelOf } from "../../core/permissions/offers.ts";
import { Field, Icon, LinkButton, Page } from "../../theme/offers.tsx";
import { unreadCount } from "../notifications/offers.tsx";
import { actingGroup, groupsOf } from "../groups/offers.tsx";
import { chatMenu } from "../messages/offers.tsx";

export const NAME_SHAPE = /^[a-z0-9_]{1,30}$/;

// The public name of a person, or null when they have none.
export async function nameOf(db: Database, personId: string): Promise<string | null> {
  const rows = await db.sql<{ name: string }[]>`
    select name from accounts_people where person_id = ${personId}
  `;
  return rows[0]?.name ?? null;
}

// Every person's ID and name, by name, for the admin pages' User pickers.
export async function everyone(db: Database): Promise<{ personId: string; name: string }[]> {
  const rows = await db.sql<{ person_id: string; name: string }[]>`
    select person_id, name from accounts_people order by lower(name), person_id limit 100000
  `;
  return rows.map((r) => ({ personId: r.person_id, name: r.name }));
}

// People whose name has these letters in it, as the old site's People search. At most 200.
export async function peopleMatching(
  db: Database,
  words: string,
): Promise<{ personId: string; name: string }[]> {
  const like = `%${words.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
  const rows = await db.sql<{ person_id: string; name: string }[]>`
    select person_id, name from accounts_people where name ilike ${like} order by name limit 200
  `;
  return rows.map((r) => ({ personId: r.person_id, name: r.name }));
}

// The person who goes by this name, or null. Names copied over from the old site can have
// capitals and spaces, such as "Tony B", so any name is looked up as it is.
export async function personNamed(
  db: Database,
  name: string,
): Promise<{ personId: string; name: string } | null> {
  if (name === "" || name.length > 200) return null;
  const rows = await db.sql<{ person_id: string; name: string }[]>`
    select person_id, name from accounts_people where name = ${name}
  `;
  const row = rows[0];
  return row === undefined ? null : { personId: row.person_id, name: row.name };
}

export type BarInfo = {
  name: string | null;
  unread?: number;
  admin?: "admin" | "master_admin" | null;
  groups?: { id: string; name: string }[];
  acting?: string | null;
  here?: string;
  // The address the butler button's AI helper opens, or none to leave the button out.
  helper?: string;
  // The chat button and its conversations, for a signed-in person.
  chat?: Child;
};

// The token the outside AI helper knows a person by, as the old site's user_token: the
// person's ID, or for a visitor an ID kept in their browser.
export function helperToken(c: Context, personId: string | null): string {
  return personId ?? visitorId(c);
}

// The AI helper's address. This copy's own helper (the assistants room) unless a setting names
// an outside one; an outside one gets the old site's settings: the token, and firsttime for a
// signed-in person. In the bar, the helper is told which post the page shows, as on the old site.
export function helperAddress(
  kit: Kit,
  token: string,
  signedIn: boolean,
  inBar: boolean,
  post = "",
): string {
  const base = signedIn ? kit.chatbot.member : kit.chatbot.guest;
  if (base === "") {
    if (!inBar) return "/assistants";
    const own = new URLSearchParams({ sidebar: "false" });
    if (post !== "") own.set("post", post);
    return `/assistants/chat?${own.toString()}`;
  }
  const q = new URLSearchParams({ user_token: token });
  if (inBar) q.set("sidebar", "false");
  if (signedIn) q.set("firsttime", "true");
  return `${base}?${q.toString()}`;
}

function Helper(props: { frame: string; signedIn: boolean }) {
  return (
    <li>
      <details class="drop">
        <summary title="AI helper">
          <Icon name="butler" label="AI helper" size="big" />
        </summary>
        <div class="drop-menu helper-menu">
          {props.signedIn ? (
            <div class="helper-see-all">
              <a class="text-main small" href="/assistants">
                See All
              </a>
            </div>
          ) : null}
          <iframe class="helper-frame" src={props.frame} title="AI helper" loading="lazy"></iframe>
        </div>
      </details>
    </li>
  );
}

// The old site's map picture in the bar: the world map of Geomaxing posts.
function MapLink() {
  return (
    <li>
      <a href="/posts/geo_maxing_posts" title="Map">
        <Icon name="map-small" label="Map" size="big" />
      </a>
    </li>
  );
}

// The white bar of icons along the top of every page, as on needpedia.org: home, search,
// notifications, groups, and a menu for the account. People in groups pick who they speak
// for at the end of the bar.
export function Bar(props: BarInfo) {
  const groups = props.groups ?? [];
  return (
    <ul class="bar">
      <li>
        <a href="/posts" title="Home">
          <Icon name="home" label="Home" size="big" />
        </a>
      </li>
      <li>
        <details class="drop">
          <summary title="Search">
            <Icon name="search" label="Search" size="big" />
          </summary>
          <div class="drop-menu">
            <form class="search" method="get" action="/posts">
              <input name="q" type="search" placeholder="Search or #tag" aria-label="Search" />
              <button class="button button-plain small" type="submit" title="Search">
                Go
              </button>
            </form>
          </div>
        </details>
      </li>
      {props.name === null ? (
        <>
          <li>
            <a class="text-link" href="/accounts/sign-up">
              Sign Up
            </a>
          </li>
          <li>
            <a class="text-link" href="/accounts/sign-in">
              Login
            </a>
          </li>
          <MapLink />
          {props.helper === undefined ? null : <Helper frame={props.helper} signedIn={false} />}
        </>
      ) : (
        <>
          {props.chat ?? null}
          <MapLink />
          <li>
            <a href="/bartering" title="Time Bank">
              <Icon name="university" label="Time Bank" size="big" />
            </a>
          </li>
          <li>
            <a
              href="/notifications"
              title="Notifications"
              class={props.unread === undefined || props.unread === 0 ? "" : "unread"}
            >
              <Icon name="bell" label="Notifications" size="big" />
            </a>
          </li>
          <li>
            <a href="/groups" title="Groups">
              <Icon name="users" label="Groups" size="big" />
            </a>
          </li>
          {props.helper === undefined ? null : <Helper frame={props.helper} signedIn={true} />}
          <li>
            <details class="drop">
              <summary title="Account">
                <Icon name="rss" label="Account" size="big" />
                <span class="caret">&#9660;</span>
              </summary>
              <div class="drop-menu end">
                {props.admin === "master_admin" ? (
                  <a href="/admin">Master Admin Area</a>
                ) : props.admin === "admin" ? (
                  <a href="/admin">Admin Area</a>
                ) : null}
                <a href="/posts/feed">{props.name}</a>
                <a href="/posts/new">Write a post</a>
                <hr />
                <form method="post" action="/accounts/sign-out">
                  <button class="as-link" type="submit">
                    Logout
                  </button>
                </form>
              </div>
            </details>
          </li>
          {groups.length === 0 ? null : (
            <li class="acting">
              <form method="post" action="/groups/act-as">
                <input type="hidden" name="back" value={props.here ?? "/posts"} />
                <select
                  name="group"
                  aria-label="Speak as"
                  onchange="this.form.submit()"
                  title="Who you post and comment as"
                >
                  <option value="" selected={props.acting === null}>
                    {props.name} (as individual)
                  </option>
                  {groups.map((g) => (
                    <option value={g.id} selected={props.acting === g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
                <noscript>
                  <button class="button button-plain small" type="submit">
                    Set
                  </button>
                </noscript>
              </form>
            </li>
          )}
        </>
      )}
    </ul>
  );
}

// The name of whoever is signed in on this request, or null.
export async function signedInName(c: Context, db: Database): Promise<string | null> {
  const who = whoIs(c);
  return who === null ? null : nameOf(db, who.personId);
}

// A whole page with the bar on top. A bare page lays out its own cards.
export async function screen(
  c: Context,
  kit: Kit,
  title: string,
  body: Child,
  opts: { bare?: boolean } = {},
) {
  const name = await signedInName(c, kit.db);
  const who = whoIs(c);
  const info: BarInfo = { name, here: new URL(c.req.url).pathname };
  const onPost = /^\/posts\/([0-9a-z]{1,30})$/.exec(info.here ?? "");
  const token = helperToken(c, who?.personId ?? null);
  info.helper = helperAddress(kit, token, who !== null, true, onPost?.[1] ?? "");
  if (who !== null) {
    info.unread = await unreadCount(kit.db, who.personId);
    const level = await levelOf(kit.db, who.personId);
    info.admin = level === "admin" || level === "master_admin" ? level : null;
    info.groups = await groupsOf(kit.db, who.personId);
    info.acting = await actingGroup(kit.db, who.personId);
    info.chat = await chatMenu(kit.db, who.personId);
  }
  return c.html(
    `<!doctype html>${(
      <Page
        title={title}
        lang="en"
        look={kit.look}
        nav={<Bar {...info} />}
        bare={opts.bare === true}
      >
        {body}
      </Page>
    )}`,
  );
}

function text(form: Record<string, unknown>, key: string): string {
  const v = form[key];
  return typeof v === "string" ? v : "";
}

// The old site's Sign Up box (devise/registrations/new): a centered card, boxes named only by
// their grey placeholder words, a full-width Sign up button, then the Log in link.
function SignUpForm(props: { name: string; email: string; problem?: string }) {
  return (
    <div class="card auth-card">
      <h1 class="center">Sign Up</h1>
      {props.problem === undefined ? null : <p class="notice">{props.problem}</p>}
      <form method="post" action="/accounts/sign-up">
        <Field label="User Name" name="name" value={props.name} quiet />
        <Field label="Email Address" name="email" type="email" value={props.email} quiet />
        <Field label="Password" name="password" type="password" quiet />
        <p class="meta auth-rule">Password must have at least 8 letters, numbers or signs.</p>
        <Field label="Confirm Password" name="password_confirmation" type="password" quiet />
        <button class="button button-main auth-submit" type="submit">
          Sign up
        </button>
      </form>
      <div class="auth-links">
        <a href="/accounts/sign-in">Log in</a>
      </div>
    </div>
  );
}

// The old site's Log in box (devise/sessions/new), with the links NP Light has under OR.
function SignInForm(props: { email: string; problem?: string }) {
  return (
    <div class="card auth-card">
      <h1 class="center">Log in</h1>
      {props.problem === undefined ? null : <p class="notice">{props.problem}</p>}
      <form method="post" action="/accounts/sign-in">
        <Field label="Email Address" name="email" type="email" value={props.email} quiet />
        <Field label="Password" name="password" type="password" quiet />
        <button class="button button-main auth-submit" type="submit">
          Log in
        </button>
      </form>
      <div class="auth-divider">
        <span>OR</span>
      </div>
      <div class="auth-links">
        <a href="/accounts/sign-up">Sign up</a>
      </div>
    </div>
  );
}

export const room: Room = {
  key: "accounts",
  mount(router, kit) {
    router.get("/", async (c) => {
      const name = await signedInName(c, kit.db);
      const body =
        name === null ? (
          <>
            <h1>Accounts</h1>
            <p>Sign in or make an account to write posts.</p>
            <LinkButton href="/accounts/sign-in" label="Sign in" />{" "}
            <LinkButton href="/accounts/sign-up" label="Sign up" kind="plain" />
          </>
        ) : (
          <>
            <h1>Accounts</h1>
            <p>You are signed in as {name}.</p>
          </>
        );
      return screen(c, kit, "Accounts", body);
    });

    router.get("/sign-up", (c) =>
      screen(c, kit, "Sign up", <SignUpForm name="" email="" />, { bare: true }),
    );

    router.post("/sign-up", async (c) => {
      const actor = await actorOf(kit.db, c);
      const form = await c.req.parseBody();
      const name = text(form, "name").trim().toLowerCase();
      const email = text(form, "email").trim();
      const password = text(form, "password");
      const again = (problem: string) =>
        screen(c, kit, "Sign up", <SignUpForm name={name} email={email} problem={problem} />, {
          bare: true,
        });
      if (!allowed(actor, "accounts.sign-up")) return again("Signing up is closed.");
      if (actor.personId !== null) return again("You are already signed in.");
      if (!NAME_SHAPE.test(name)) return again("Names use only a to z, 0 to 9 and _ (30 at most).");
      const checked = await kit.doorIn.takeIn(name, "profile");
      if (!checked.ok) return again("That name is not allowed.");
      if ((await personNamed(kit.db, name)) !== null) return again("That name is taken.");
      if (password.length < 8 || password.length > 1024)
        return again("Passwords need 8 or more letters.");
      // As on the old site, a confirmation that was sent must match; one not sent is not checked.
      const confirm = form["password_confirmation"];
      if (typeof confirm === "string" && confirm !== password)
        return again("Password confirmation doesn't match Password");
      let personId: string | null;
      try {
        personId = await kit.auth.addLogin(email, password);
      } catch {
        return again("That email address does not look right.");
      }
      if (personId === null) return again("That email already has an account. Sign in instead.");
      try {
        await kit.db.sql`
          insert into accounts_people (person_id, name) values (${personId}, ${name})
        `;
      } catch {
        return again("That name is taken.");
      }
      await kit.events.emit("accounts.signed-up", { personId, throughAssistant: false }, null, {
        name,
      });
      await kit.auth.signIn(c, email, password);
      return c.redirect("/posts", 303);
    });

    router.get("/sign-in", (c) =>
      screen(c, kit, "Log in", <SignInForm email="" />, { bare: true }),
    );

    router.post("/sign-in", async (c) => {
      const form = await c.req.parseBody();
      const email = text(form, "email").trim();
      const password = text(form, "password");
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "accounts.sign-in"))
        return screen(c, kit, "Log in", <SignInForm email={email} problem="Closed." />, {
          bare: true,
        });
      const personId = await kit.auth.signIn(c, email, password);
      if (personId === null) {
        const problem = "That email and password do not match an account.";
        return screen(c, kit, "Log in", <SignInForm email={email} problem={problem} />, {
          bare: true,
        });
      }
      return c.redirect("/posts", 303);
    });

    // A one-time sign-in link, made by tools/admin.ts. It keeps this browser signed in.
    router.get("/link/:code", async (c) => {
      const personId = await kit.auth.signInWithCode(c, c.req.param("code"));
      if (personId === null) {
        const body = (
          <>
            <h1>Link used up</h1>
            <p>This sign-in link was already used or is more than a day old.</p>
          </>
        );
        return screen(c, kit, "Link used up", body);
      }
      return c.redirect("/posts", 303);
    });

    router.post("/sign-out", async (c) => {
      await kit.auth.signOut(c);
      return c.redirect("/posts", 303);
    });
  },
};
