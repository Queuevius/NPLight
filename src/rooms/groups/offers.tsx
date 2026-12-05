// Room 8: Groups. Group accounts with a name, a description, an owner and members.
// A group is open (anyone joins at once) or by request (the owner says yes or no).
import type { Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { isId, newId } from "../../core/ids/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { Button, Field, LinkButton, Select, TextArea } from "../../theme/offers.tsx";
import { nameOf, screen } from "../accounts/offers.tsx";

type Group = { id: string; name: string; about: string; ownerId: string; joinMode: string };
type Member = { personId: string; status: string };

async function groupById(db: Database, id: string): Promise<Group | null> {
  if (!isId(id)) return null;
  const rows = await db.sql<
    { id: string; name: string; about: string; owner_id: string; join_mode: string }[]
  >`
    select id, name, about, owner_id, join_mode from groups_groups where id = ${id}
  `;
  const r = rows[0];
  return r === undefined
    ? null
    : { id: r.id, name: r.name, about: r.about, ownerId: r.owner_id, joinMode: r.join_mode };
}

async function membersOf(db: Database, groupId: string): Promise<Member[]> {
  const rows = await db.sql<{ person_id: string; status: string }[]>`
    select person_id, status from groups_members where group_id = ${groupId} order by joined_at
  `;
  return rows.map((r) => ({ personId: r.person_id, status: r.status }));
}

// The groups a person belongs to, by name.
export async function groupsOf(
  db: Database,
  personId: string,
): Promise<{ id: string; name: string }[]> {
  return db.sql<{ id: string; name: string }[]>`
    select g.id, g.name from groups_groups g join groups_members m on m.group_id = g.id
    where m.person_id = ${personId} and m.status = 'member' order by g.name
  `;
}

// The names of groups by their IDs. Unknown IDs are left out.
export async function groupNames(db: Database, ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const wanted = [...new Set(ids.filter((id) => isId(id)))];
  if (wanted.length === 0) return out;
  const rows = await db.sql<{ id: string; name: string }[]>`
    select id, name from groups_groups where id in ${db.sql(wanted)}
  `;
  for (const r of rows) out.set(r.id, r.name);
  return out;
}

// The group this person is speaking for, or null for themselves. Only counts while they are
// still a member.
export async function actingGroup(db: Database, personId: string): Promise<string | null> {
  const rows = await db.sql<{ group_id: string }[]>`
    select a.group_id from groups_acting a
    join groups_members m on m.group_id = a.group_id and m.person_id = a.person_id
    where a.person_id = ${personId} and m.status = 'member'
  `;
  return rows[0]?.group_id ?? null;
}

function text(form: Record<string, unknown>, key: string): string {
  const v = form[key];
  return typeof v === "string" ? v : "";
}

const JOIN_CHOICES = [
  { value: "open", label: "Anyone can join" },
  { value: "request", label: "People ask to join, the owner says yes or no" },
];

function GroupForm(props: { name: string; about: string; joinMode: string; problem?: string }) {
  return (
    <>
      <h1>Start a group</h1>
      {props.problem === undefined ? null : <p class="notice">{props.problem}</p>}
      <form method="post" action="/groups/new">
        <Field label="Group name" name="name" value={props.name} />
        <TextArea label="What the group is about" name="about" value={props.about} />
        <Select label="Joining" name="join" choices={JOIN_CHOICES} value={props.joinMode} />
        <Button label="Start the group" />
      </form>
    </>
  );
}

export const room: Room = {
  key: "groups",
  mount(router, kit) {
    router.get("/", async (c) => {
      const actor = await actorOf(kit.db, c);
      const rows = await kit.db.sql<{ id: string; name: string; about: string; n: string }[]>`
        select g.id, g.name, g.about,
          (select count(*) from groups_members m
            where m.group_id = g.id and m.status = 'member')::text as n
        from groups_groups g order by g.name limit 500
      `;
      const body = (
        <>
          <h1>Groups</h1>
          {allowed(actor, "groups.create") ? (
            <LinkButton href="/groups/new" label="Start a group" />
          ) : null}
          {rows.length === 0 ? <p>No groups yet.</p> : null}
          <ul class="post-list">
            {rows.map((g) => (
              <li>
                <a href={`/groups/${g.id}`}>{g.name}</a>
                <div class="meta">
                  {g.n} members. {g.about.slice(0, 140)}
                </div>
              </li>
            ))}
          </ul>
        </>
      );
      return screen(c, kit, "Groups", body);
    });

    router.get("/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "groups.create")) return c.redirect("/accounts/sign-in", 303);
      return screen(c, kit, "Start a group", <GroupForm name="" about="" joinMode="open" />);
    });

    router.post("/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "groups.create") || actor.personId === null)
        return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody();
      const name = text(form, "name");
      const about = text(form, "about");
      const joinMode = text(form, "join") === "request" ? "request" : "open";
      const again = (problem: string) =>
        screen(
          c,
          kit,
          "Start a group",
          <GroupForm name={name} about={about} joinMode={joinMode} problem={problem} />,
        );
      const n = await kit.doorIn.takeIn(name, "site");
      if (!n.ok || n.text.length > 100) return again("Please give the group a short name.");
      const a = await kit.doorIn.takeIn(about === "" ? n.text : about, "site");
      if (!a.ok) return again("Something in the description is not allowed.");
      const id = newId();
      await kit.db.sql`
        insert into groups_groups (id, name, about, owner_id, join_mode)
        values (${id}, ${n.text}, ${a.text}, ${actor.personId}, ${joinMode})
      `;
      await kit.db.sql`
        insert into groups_members (group_id, person_id, status)
        values (${id}, ${actor.personId}, 'member')
      `;
      const by = { personId: actor.personId, throughAssistant: false };
      await kit.events.emit("groups.created", by, null, { groupId: id, name: n.text });
      return c.redirect(`/groups/${id}`, 303);
    });

    // Picks who this person speaks for: themselves, or one of their groups.
    router.post("/act-as", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null) return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody();
      const groupId = text(form, "group");
      const back = text(form, "back");
      const mine = await groupsOf(kit.db, actor.personId);
      await kit.db.sql`delete from groups_acting where person_id = ${actor.personId}`;
      if (
        mine.some((g) => g.id === groupId) &&
        allowed(actor, "groups.act-as", {
          ownerId: actor.personId,
          members: [],
        })
      ) {
        await kit.db.sql`
          insert into groups_acting (person_id, group_id) values (${actor.personId}, ${groupId})
        `;
      }
      return c.redirect(back.startsWith("/") && !back.startsWith("//") ? back : "/posts", 303);
    });

    router.get("/:id", async (c) => {
      const group = await groupById(kit.db, c.req.param("id"));
      if (group === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      const members = await membersOf(kit.db, group.id);
      const me = members.find((m) => m.personId === actor.personId);
      const isOwner = actor.personId === group.ownerId;
      const names = new Map<string, string>();
      for (const m of members) names.set(m.personId, (await nameOf(kit.db, m.personId)) ?? "?");
      const joined = members.filter((m) => m.status === "member");
      const asking = members.filter((m) => m.status === "requested");
      const base = `/groups/${group.id}`;
      let action = null;
      if (actor.personId === null) {
        action = <p>Sign in to join.</p>;
      } else if (me?.status === "member" && !isOwner) {
        action = (
          <form method="post" action={`${base}/leave`}>
            <Button label="Leave the group" kind="plain" />
          </form>
        );
      } else if (me?.status === "requested") {
        action = <p>You asked to join. The owner will answer.</p>;
      } else if (me === undefined) {
        action = (
          <form method="post" action={`${base}/join`}>
            <Button label={group.joinMode === "open" ? "Join" : "Ask to join"} />
          </form>
        );
      }
      const body = (
        <>
          <p class="kind">Group</p>
          <h1>{group.name}</h1>
          {group.about.split(/\n\s*\n/).map((part) => (
            <p>{part}</p>
          ))}
          {action}
          <section class="panel">
            <h2>Members ({joined.length})</h2>
            <ul>
              {joined.map((m) => (
                <li>
                  <a href={`/posts/by/${names.get(m.personId) ?? ""}`}>{names.get(m.personId)}</a>
                  {m.personId === group.ownerId ? " (owner)" : ""}
                </li>
              ))}
            </ul>
          </section>
          {isOwner && asking.length > 0 ? (
            <section class="panel">
              <h2>Asking to join</h2>
              {asking.map((m) => (
                <div class="row">
                  <span>{names.get(m.personId)}</span>
                  <form method="post" action={`${base}/answer/${m.personId}/yes`}>
                    <Button label="Let in" />
                  </form>
                  <form method="post" action={`${base}/answer/${m.personId}/no`}>
                    <Button label="Say no" kind="plain" />
                  </form>
                </div>
              ))}
            </section>
          ) : null}
        </>
      );
      return screen(c, kit, group.name, body);
    });

    router.post("/:id/join", async (c) => {
      const group = await groupById(kit.db, c.req.param("id"));
      if (group === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null || !allowed(actor, "groups.ask-to-join"))
        return c.redirect("/accounts/sign-in", 303);
      const status = group.joinMode === "open" ? "member" : "requested";
      await kit.db.sql`
        insert into groups_members (group_id, person_id, status)
        values (${group.id}, ${actor.personId}, ${status}) on conflict do nothing
      `;
      return c.redirect(`/groups/${group.id}`, 303);
    });

    router.post("/:id/leave", async (c) => {
      const group = await groupById(kit.db, c.req.param("id"));
      if (group === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null || actor.personId === group.ownerId)
        return c.redirect(`/groups/${group.id}`, 303);
      await kit.db.sql`
        delete from groups_members where group_id = ${group.id} and person_id = ${actor.personId}
      `;
      return c.redirect(`/groups/${group.id}`, 303);
    });

    router.post("/:id/answer/:personId/:yes", async (c) => {
      const group = await groupById(kit.db, c.req.param("id"));
      if (group === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      const holder = { ownerId: group.ownerId, members: [] };
      if (!allowed(actor, "groups.manage", holder)) return c.redirect(`/groups/${group.id}`, 303);
      const personId = c.req.param("personId");
      if (c.req.param("yes") === "yes") {
        await kit.db.sql`
          update groups_members set status = 'member'
          where group_id = ${group.id} and person_id = ${personId} and status = 'requested'
        `;
      } else {
        await kit.db.sql`
          delete from groups_members
          where group_id = ${group.id} and person_id = ${personId} and status = 'requested'
        `;
      }
      return c.redirect(`/groups/${group.id}`, 303);
    });
  },
};
