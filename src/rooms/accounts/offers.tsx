// Room 1: Accounts. Sign up, sign in and sign out, and each person's public name.
// The name is also the fediverse handle, so it follows the same shape: a to z, 0 to 9, _.
import type { Context } from "hono";
import type { Child } from "hono/jsx";
import type { Kit, Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { whoIs } from "../../core/auth/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { Button, Field, LinkButton, Page } from "../../theme/offers.tsx";
import { unreadCount } from "../notifications/offers.tsx";

export const NAME_SHAPE = /^[a-z0-9_]{1,30}$/;

// The public name of a person, or null when they have none.
export async function nameOf(db: Database, personId: string): Promise<string | null> {
  const rows = await db.sql<{ name: string }[]>`
    select name from accounts_people where person_id = ${personId}
  `;
  return rows[0]?.name ?? null;
}

// The person who goes by this name, or null.
export async function personNamed(
  db: Database,
  name: string,
): Promise<{ personId: string; name: string } | null> {
  if (!NAME_SHAPE.test(name)) return null;
  const rows = await db.sql<{ person_id: string; name: string }[]>`
    select person_id, name from accounts_people where name = ${name}
  `;
  const row = rows[0];
  return row === undefined ? null : { personId: row.person_id, name: row.name };
}

// The links along the top of every page: where to go, a search box, and who is signed in.
export function Bar(props: { name: string | null; unread?: number }) {
  return (
    <nav class="bar">
      <a href="/posts">Posts</a>
      <a href="/groups">Groups</a>
      <form class="search" method="get" action="/posts">
        <input name="q" type="search" placeholder="Search or #tag" aria-label="Search" />
      </form>
      {props.name === null ? (
        <>
          <a href="/accounts/sign-in">Sign in</a>
          <a href="/accounts/sign-up">Sign up</a>
        </>
      ) : (
        <>
          <a href="/posts/new">Write a post</a>
          <a href="/notifications">
            Notifications
            {props.unread === undefined || props.unread === 0 ? "" : ` (${props.unread})`}
          </a>
          <a href={`/posts/by/${props.name}`}>{props.name}</a>
          <form method="post" action="/accounts/sign-out">
            <Button label="Sign out" kind="plain" />
          </form>
        </>
      )}
    </nav>
  );
}

// The name of whoever is signed in on this request, or null.
export async function signedInName(c: Context, db: Database): Promise<string | null> {
  const who = whoIs(c);
  return who === null ? null : nameOf(db, who.personId);
}

// A whole page with the bar on top.
export async function screen(c: Context, kit: Kit, title: string, body: Child) {
  const name = await signedInName(c, kit.db);
  const who = whoIs(c);
  const unread = who === null ? 0 : await unreadCount(kit.db, who.personId);
  return c.html(
    `<!doctype html>${(
      <Page title={title} lang="en" look={kit.look} nav={<Bar name={name} unread={unread} />}>
        {body}
      </Page>
    )}`,
  );
}

function text(form: Record<string, unknown>, key: string): string {
  const v = form[key];
  return typeof v === "string" ? v : "";
}

function SignUpForm(props: { name: string; email: string; problem?: string }) {
  return (
    <>
      <h1>Sign up</h1>
      {props.problem === undefined ? null : <p class="notice">{props.problem}</p>}
      <form method="post" action="/accounts/sign-up">
        <Field label="Name" name="name" value={props.name} />
        <Field label="Email" name="email" type="email" value={props.email} />
        <Field label="Password (8 or more letters)" name="password" type="password" />
        <Button label="Sign up" />
      </form>
    </>
  );
}

function SignInForm(props: { email: string; problem?: string }) {
  return (
    <>
      <h1>Sign in</h1>
      {props.problem === undefined ? null : <p class="notice">{props.problem}</p>}
      <form method="post" action="/accounts/sign-in">
        <Field label="Email" name="email" type="email" value={props.email} />
        <Field label="Password" name="password" type="password" />
        <Button label="Sign in" />
      </form>
    </>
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

    router.get("/sign-up", (c) => screen(c, kit, "Sign up", <SignUpForm name="" email="" />));

    router.post("/sign-up", async (c) => {
      const actor = await actorOf(kit.db, c);
      const form = await c.req.parseBody();
      const name = text(form, "name").trim().toLowerCase();
      const email = text(form, "email").trim();
      const password = text(form, "password");
      const again = (problem: string) =>
        screen(c, kit, "Sign up", <SignUpForm name={name} email={email} problem={problem} />);
      if (!allowed(actor, "accounts.sign-up")) return again("Signing up is closed.");
      if (actor.personId !== null) return again("You are already signed in.");
      if (!NAME_SHAPE.test(name)) return again("Names use only a to z, 0 to 9 and _ (30 at most).");
      const checked = await kit.doorIn.takeIn(name, "profile");
      if (!checked.ok) return again("That name is not allowed.");
      if ((await personNamed(kit.db, name)) !== null) return again("That name is taken.");
      if (password.length < 8 || password.length > 1024)
        return again("Passwords need 8 or more letters.");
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

    router.get("/sign-in", (c) => screen(c, kit, "Sign in", <SignInForm email="" />));

    router.post("/sign-in", async (c) => {
      const form = await c.req.parseBody();
      const email = text(form, "email").trim();
      const password = text(form, "password");
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "accounts.sign-in"))
        return screen(c, kit, "Sign in", <SignInForm email={email} problem="Closed." />);
      const personId = await kit.auth.signIn(c, email, password);
      if (personId === null) {
        const problem = "That email and password do not match an account.";
        return screen(c, kit, "Sign in", <SignInForm email={email} problem={problem} />);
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
