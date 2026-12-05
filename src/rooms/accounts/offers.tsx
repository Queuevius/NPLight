// Room 1: Accounts. Sign up, sign in and sign out, and each person's public name.
import type { Context } from "hono";
import type { Child } from "hono/jsx";
import type { Kit, Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { whoIs } from "../../core/auth/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { Button, Field, LinkButton, Page } from "../../theme/offers.tsx";
import { unreadCount } from "../notifications/offers.tsx";

export const NAME_SHAPE = /^[a-z0-9_]{1,30}$/;

export async function nameOf(db: Database, personId: string): Promise<string | null> {
  const rows = await db.sql<{ name: string }[]>`select name from accounts_people where person_id = ${personId}`;
  return rows[0]?.name ?? null;
}

export async function personNamed(
  db: Database,
  name: string,
): Promise<{ personId: string; name: string } | null> {
  if (!NAME_SHAPE.test(name)) return null;
  const rows = await db.sql<{ person_id: string; name: string }[]>`select person_id, name from accounts_people where name = ${name}`;
  const row = rows[0];
  return row === undefined ? null : { personId: row.person_id, name: row.name };
}

// The top bar, cloned from needpedia.org: home icon, Sign Up / Login (or your
// account links when signed in), the map icon, and the Lotte chat drop-down.
export function Bar(props: { name: string | null; unread?: number }) {
  return (
    <ul class="list-inline mx-auto justify-content-center">
      <li>
        <a href="/">
          <span><i class="fa fa-home" aria-hidden="true"></i></span>
        </a>
      </li>
      {props.name === null ? (
        <>
          <li class="nav-item"><a class="mt-2" href="/accounts/sign-up">Sign Up</a></li>
          <li class="nav-item"><a class="mt-2" href="/accounts/sign-in">Login</a></li>
        </>
      ) : (
        <>
          <li class="nav-item">
            <form class="nav-search" method="get" action="/posts">
              <input class="form-control form-control-sm" name="q" placeholder="Search" />
            </form>
          </li>
          <li class="nav-item"><a class="mt-2" href="/groups">Groups</a></li>
          <li class="nav-item">
            <a class="mt-2" href="/notifications">
              Notifications{props.unread === undefined || props.unread === 0 ? "" : ` (${props.unread})`}
            </a>
          </li>
          <li class="nav-item">
            <details class="nav-drop">
              <summary class="nav-toggle mt-2">{props.name}</summary>
              <div class="dropdown-menu account-menu">
                <a class="dropdown-item" href={`/posts/by/${props.name}`}>Profile</a>
                <form method="post" action="/accounts/sign-out">
                  <button class="dropdown-item" type="submit">Logout</button>
                </form>
              </div>
            </details>
          </li>
        </>
      )}
      <li class="map-icon">
        <a href="/posts"><img class="img-fluid" alt="Map" src="/assets/map-small-f183d28a37b8a07ed3cddb39da857741dc03b3545984dd0760de80344f7fd1a8.png" /></a>
      </li>
      <li class="nav-item">
        <details class="nav-drop">
          <summary class="nav-toggle">
            <img id="toggleImage" class="img-fluid buttler-img" alt="AI helper" src="/assets/buttler-cb9fae3a41d5541280bc7b7afe61e8533f507cf485afc83e913e686a3e3e4490.png" />
          </summary>
          <div class="dropdown-menu chat-dropdown border shadow">
            <div class="card border-0">
              <div class="card-body p-0">
                <iframe class="w-100 chat-frame" title="Needpedia chat" src="https://needpedia-greeter-production.vercel.app/?sidebar=false" />
              </div>
            </div>
          </div>
        </details>
      </li>
    </ul>
  );
}

export async function signedInName(c: Context, db: Database): Promise<string | null> {
  const who = whoIs(c);
  return who === null ? null : nameOf(db, who.personId);
}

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
        <Field label="Password" name="password" type="password" />
        <Button label="Sign up" />
      </form>
      <p><a href="/accounts/sign-in">Already have an account? Sign in</a></p>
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
      <p><a href="/accounts/sign-up">Need an account? Sign up</a></p>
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
            <p>
              <LinkButton href="/accounts/sign-in" label="Sign in" />{" "}
              <LinkButton href="/accounts/sign-up" label="Sign up" kind="plain" />
            </p>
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
        await kit.db.sql`insert into accounts_people (person_id, name) values (${personId}, ${name})`;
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
        return screen(c, kit, "Sign in", <SignInForm email={email} problem="Signing in is closed." />);
      const personId = await kit.auth.signIn(c, email, password);
      if (personId === null) {
        return screen(
          c,
          kit,
          "Sign in",
          <SignInForm email={email} problem="That email and password do not match an account." />,
        );
      }
      return c.redirect("/posts", 303);
    });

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
